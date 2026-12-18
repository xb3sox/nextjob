"use client";

import { Trans, useTranslation } from "@workspace/i18n";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

export const PricingDisclaimer = () => {
  // `Trans` falls back to react-i18next's process-wide instance, which a
  // concurrent request in another locale can replace during SSR (#561).
  const { t, i18n } = useTranslation("billing");

  return (
    <p className="text-muted-foreground max-w-md text-center text-sm">
      <Trans
        t={t}
        i18n={i18n}
        i18nKey="pricing.disclaimer"
        ns="billing"
        components={{
          reference: (
            <TurboLink
              href={pathsConfig.marketing.contact}
              className="underline underline-offset-4 hover:no-underline"
            />
          ),
        }}
      />
    </p>
  );
};

PricingDisclaimer.displayName = "PricingDisclaimer";
