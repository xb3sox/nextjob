import { logger } from "@workspace/shared/logger";

import { deliverEmail, isSafeEmailError } from "./deliver";
import { strategy } from "./providers";
import { getTemplate } from "./templates";

import type { DeliveryResult } from "./deliver";
import type { EmailTemplate, EmailVariables } from "./types";

/**
 * Sends one email. `beforeSend`, when given, runs after the email is built
 * and right before it goes to the provider; returning false cancels it.
 * Failures are thrown as SafeEmailError: they name the template, the stage
 * and a provider code, never the address or the provider's response.
 */
const sendEmailChecked = async <T extends EmailTemplate>({
  to,
  template,
  locale,
  variables,
  beforeSend,
}: {
  to: string;
  template: T;
  variables: EmailVariables[T];
  locale?: string;
  beforeSend?: () => Promise<boolean>;
}): Promise<DeliveryResult> => {
  // Addresses are personal data: logs name the template only.
  logger.info(`Sending email ${template}`);

  try {
    const result = await deliverEmail({
      template,
      render: () => getTemplate({ id: template, variables, locale }),
      beforeSend,
      transport: ({ html, text, subject }) =>
        strategy.send({ to, subject, html, text }),
    });
    logger.info(
      result.status === "sent"
        ? `Email ${template} sent`
        : `Email ${template} cancelled before sending`,
    );
    return result;
  } catch (error) {
    logger.error(
      isSafeEmailError(error)
        ? error.message
        : `Email ${template} failed (EMAIL_SEND_FAILED)`,
    );
    throw error;
  }
};

/** Sends one email (see sendEmailChecked); resolves once it is sent or cancelled. */
const sendEmail = async <T extends EmailTemplate>(
  input: Parameters<typeof sendEmailChecked<T>>[0],
): Promise<void> => {
  await sendEmailChecked(input);
};

export { sendEmail, sendEmailChecked };
export { isSafeEmailError } from "./deliver";
export type { DeliveryResult, SafeEmailError } from "./deliver";
