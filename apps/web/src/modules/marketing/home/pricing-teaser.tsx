import {
  BillingModel,
  BillingType,
  RecurringInterval,
  formatPrice,
  getFilteredPlans,
} from "@workspace/billing";
import { isKey } from "@workspace/i18n";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

/**
 * The plans at a glance, from the same billing config as the pricing page:
 * each plan's monthly price, so visitors see the cost before they click.
 * Discounts, other intervals and usage pricing live on the pricing page.
 */
export const PricingTeaser = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const billing = await getTranslation({ ns: ["billing", "common"] });
  // Plan copy is config keys in the billing namespace, as on the pricing
  // page; a key without a translation shows as written.
  const planText = (key: string) =>
    isKey(key, billing.i18n, "billing") ? billing.t(key) : key;

  const plans = getFilteredPlans({ hidden: false }).flatMap((plan) => {
    const monthly = plan.variants.find(
      (variant) =>
        variant.model === BillingModel.RECURRING &&
        variant.type === BillingType.FLAT &&
        "interval" in variant &&
        variant.interval === RecurringInterval.MONTH,
    );
    return monthly && "cost" in monthly ? [{ plan, monthly }] : [];
  });
  if (plans.length === 0) return null;

  return (
    <Section
      id="plans"
      className="items-start! gap-12! border-t py-20! md:gap-16! md:py-28!"
    >
      <SectionHeader
        title={t("pricingTeaser.title")}
        description={t("pricingTeaser.description")}
      />

      <ol className="divide-border w-full divide-y border-y">
        {plans.map(({ plan, monthly }) => (
          <li
            key={plan.id}
            className="grid grid-cols-1 gap-1.5 py-6 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline sm:gap-8"
          >
            <p className="flex items-baseline gap-2.5 text-lg font-semibold tracking-tight">
              {planText(plan.name)}
              {plan.badge ? (
                <span className="text-muted-foreground text-xs font-normal">
                  {planText(plan.badge)}
                </span>
              ) : null}
            </p>
            <p className="text-muted-foreground text-pretty">
              {planText(plan.description)}
            </p>
            <p className="flex items-baseline gap-1.5 sm:justify-end">
              <span className="text-2xl font-semibold tracking-tight tabular-nums">
                {formatPrice(
                  {
                    amount: monthly.cost,
                    ...("currency" in monthly
                      ? { currency: monthly.currency }
                      : {}),
                  },
                  billing.i18n.language,
                )}
              </span>
              <span className="text-muted-foreground text-sm">
                / {billing.t("common:month")}
              </span>
            </p>
          </li>
        ))}
      </ol>

      <TurboLink
        href={pathsConfig.marketing.pricing}
        className={buttonVariants({ variant: "outline" })}
      >
        {t("pricingTeaser.cta")}
        <Icons.ArrowRight className="rtl:rotate-180" aria-hidden />
      </TurboLink>
    </Section>
  );
};
