import * as React from "react";
import { Heading, Link, Preview, Text } from "react-email";

import { getTranslation } from "@workspace/i18n/server";
import { getOrigin } from "@workspace/shared/utils";

import { Button } from "./_components/button";
import { Layout } from "./_components/layout/layout";

import type { CommonEmailProps, EmailTemplate, EmailVariables } from "../types";

type Props = EmailVariables[typeof EmailTemplate.WELCOME] & CommonEmailProps;

/**
 * Sent once when an account is created. It points at the two ways to
 * start (a role or a CV) and says nothing about what the candidate has
 * uploaded.
 */
export const Welcome = async ({ roleUrl, cvUrl, locale }: Props) => {
  const { t } = await getTranslation({ locale, ns: "dashboard" });
  const origin = getOrigin(roleUrl);

  return (
    <Layout origin={origin} locale={locale}>
      <Preview>{t("nextjob.welcome.email.preview")}</Preview>
      <Heading className="leading-tight tracking-tight">
        {t("nextjob.welcome.email.heading")}
      </Heading>

      <Text>{t("nextjob.welcome.email.body")}</Text>

      <Button href={roleUrl}>{t("nextjob.welcome.email.roleCta")}</Button>

      <Text>
        {t("nextjob.welcome.email.cvPrompt")}{" "}
        <Link
          href={cvUrl}
          className="text-foreground font-medium"
          style={{ textDecoration: "underline" }}
        >
          {t("nextjob.welcome.email.cvCta")}
        </Link>
      </Text>

      <Text className="text-muted-foreground">
        {t("nextjob.welcome.email.disclaimer")}
      </Text>
    </Layout>
  );
};

Welcome.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "dashboard" });
  return t("nextjob.welcome.email.subject");
};

Welcome.PreviewProps = {
  locale: "en",
  roleUrl: "http://localhost:3000/dashboard/jobs",
  cvUrl: "http://localhost:3000/dashboard/career",
};

export default Welcome;
