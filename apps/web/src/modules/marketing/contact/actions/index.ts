"use server";

import { headers } from "next/headers";

import { incrementSharedCounter } from "@workspace/api/lib/shared-counter";
import { EmailTemplate } from "@workspace/email";
import { sendEmail } from "@workspace/email/server";
import { logger } from "@workspace/shared/logger";

import { getTranslation } from "~/lib/i18n";

import env from "../../../../../env.config";
import { contactFormSchema } from "../utils/schema";

const CONTACT_WINDOW_MS = 60 * 60 * 1000;
const CONTACT_MAX_PER_WINDOW = 5;

export const sendContactForm = async (data: unknown) => {
  const { t } = await getTranslation({ ns: "common" });

  const parsed = contactFormSchema.safeParse(data);
  if (!parsed.success) {
    return { error: t("error.invalid") };
  }

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  try {
    const count = await incrementSharedCounter({
      key: `contact-form:${ip ?? "unknown"}`,
      windowMs: CONTACT_WINDOW_MS,
    });
    if (count > CONTACT_MAX_PER_WINDOW) return { error: t("error.general") };

    await sendEmail({
      to: env.CONTACT_EMAIL,
      template: EmailTemplate.CONTACT_FORM,
      variables: parsed.data,
    });
    return { error: null };
  } catch (error) {
    logger.error(error);
    return { error: t("error.general") };
  }
};
