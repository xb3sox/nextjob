import * as React from "react";
import { Heading, Preview, Text } from "react-email";

import { getTranslation } from "@workspace/i18n/server";
import { getOrigin } from "@workspace/shared/utils";

import { Button } from "../_components/button";
import { Layout } from "../_components/layout/layout";
import { formatDate } from "./format";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.TRIAL_ENDING] &
  CommonEmailProps;

export const TrialEnding = async ({
  trialEndsAt,
  billingUrl,
  locale,
}: Props) => {
  const { t } = await getTranslation({ locale, ns: "billing" });
  const date = formatDate(trialEndsAt, locale);

  return (
    <Layout origin={getOrigin(billingUrl)} locale={locale}>
      <Preview>{t("email.trialEnding.preview", { date })}</Preview>
      <Heading className="leading-tight tracking-tight">
        {t("email.trialEnding.subject")}
      </Heading>

      <Text>{t("email.trialEnding.body", { date })}</Text>

      <Button href={billingUrl}>{t("email.trialEnding.cta")}</Button>

      <Text className="text-muted-foreground">
        {t("email.trialEnding.disclaimer")}
      </Text>
    </Layout>
  );
};

TrialEnding.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "billing" });
  return t("email.trialEnding.subject");
};

TrialEnding.PreviewProps = {
  trialEndsAt: "2026-12-24T00:00:00.000Z",
  billingUrl: "http://localhost:3000/dashboard/settings/billing",
  locale: "en",
};

export default TrialEnding;
