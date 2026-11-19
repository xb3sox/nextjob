import { getFilteredPlans, isFree } from "@workspace/billing";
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
 * names and what each is for, no prices (those depend on interval and
 * discounts, and live on the pricing page).
 */
export const PricingTeaser = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const billing = await getTranslation({ ns: "billing" });
  // Plan copy is config keys in the billing namespace, as on the pricing
  // page; a key without a translation shows as written.
  const planText = (key: string) =>
    isKey(key, billing.i18n, "billing") ? billing.t(key) : key;
  const plans = getFilteredPlans({ hidden: false }).filter(
    (plan) => plan.variants.length > 0,
  );
  if (plans.length === 0) return null;

  return (
    <Section
      id="plans"
      className="items-start! gap-10! border-b py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
    >
      <SectionHeader
        kicker={t("pricingTeaser.kicker")}
        title={t("pricingTeaser.title")}
        description={t("pricingTeaser.description")}
      />

      <ol className="divide-border w-full divide-y border-y">
        {plans.map((plan) => {
          const startsFree = plan.variants.some((variant) => isFree(variant));
          return (
            <li
              key={plan.id}
              className="grid grid-cols-1 gap-1 py-5 sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-6"
            >
              <p className="text-lg font-semibold tracking-tight">
                {planText(plan.name)}
              </p>
              <p className="text-muted-foreground text-sm text-pretty">
                {planText(plan.description)}
              </p>
              {startsFree ? (
                <p className="text-brass-ink dark:text-brass-bright text-2xs font-mono tracking-[0.12em] uppercase">
                  {t("pricingTeaser.start")}
                </p>
              ) : plan.badge ? (
                <p className="text-muted-foreground text-2xs font-mono tracking-[0.12em] uppercase">
                  {planText(plan.badge)}
                </p>
              ) : (
                <span aria-hidden />
              )}
            </li>
          );
        })}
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
