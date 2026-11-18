import { logger } from "@workspace/shared/logger";

import { strategy } from "./providers";
import { getTemplate } from "./templates";

import type { EmailTemplate, EmailVariables } from "./types";

const sendEmail = async <T extends EmailTemplate>({
  to,
  template,
  locale,
  variables,
}: {
  to: string;
  template: T;
  variables: EmailVariables[T];
  locale?: string;
}) => {
  // Addresses are personal data: logs name the template only.
  logger.info(`Sending email ${template}`);

  try {
    const { html, text, subject } = await getTemplate({
      id: template,
      variables,
      locale,
    });

    const result = await strategy.send({ to, subject, html, text });
    logger.info(`Email ${template} sent`);

    return result;
  } catch (error) {
    logger.error(error, `Failed to send email ${template}`);
    throw error;
  }
};

export { sendEmail };
