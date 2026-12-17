import * as React from "react";
import { Heading, Preview, Text } from "react-email";

import { getTranslation } from "@workspace/i18n/server";
import { getOrigin } from "@workspace/shared/utils";

import { Button } from "../_components/button";
import { Layout } from "../_components/layout/layout";
import { formatDate, formatMinorAmount } from "./format";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.PAYMENT_FAILED] &
  CommonEmailProps;

export const PaymentFailed = async ({
  amountDue,
  currency,
  nextAttemptAt,
  billingUrl,
  locale,
}: Props) => {
  const { t } = await getTranslation({ locale, ns: "billing" });
  const amount = formatMinorAmount({ amount: amountDue, currency, locale });

  return (
    <Layout origin={getOrigin(billingUrl)} locale={locale}>
      <Preview>{t("email.paymentFailed.preview", { amount })}</Preview>
      <Heading className="leading-tight tracking-tight">
        {t("email.paymentFailed.subject")}
      </Heading>

      <Text>{t("email.paymentFailed.body", { amount })}</Text>

      {nextAttemptAt && (
        <Text>
          {t("email.paymentFailed.nextAttempt", {
            date: formatDate(nextAttemptAt, locale),
          })}
        </Text>
      )}

      <Button href={billingUrl}>{t("email.paymentFailed.cta")}</Button>

      <Text className="text-muted-foreground">
        {t("email.paymentFailed.disclaimer")}
      </Text>
    </Layout>
  );
};

PaymentFailed.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "billing" });
  return t("email.paymentFailed.subject");
};

PaymentFailed.PreviewProps = {
  amountDue: 1900,
  currency: "usd",
  nextAttemptAt: "2026-12-20T00:00:00.000Z",
  billingUrl: "http://localhost:3000/dashboard/settings/billing",
  locale: "en",
};

export default PaymentFailed;
