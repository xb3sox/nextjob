import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { RadialGlow } from "~/modules/marketing/home/illustrations/backdrop";
import { SealMark } from "~/modules/marketing/home/illustrations/seal";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section } from "~/modules/marketing/layout/section";

export const FinalCta = async () => {
  const { t } = await getTranslation({ ns: ["common", "marketing"] });
  const session = await getSession();

  return (
    <Section
      id="cta"
      className="relative gap-0! overflow-clip py-28! sm:max-w-6xl! md:py-36!"
    >
      {/* The second and last radial wash on the page */}
      <RadialGlow
        intensity={20}
        className="start-1/2 top-[-40%] h-[560px] w-[760px] -translate-x-1/2"
      />

      <BlurFade className="relative flex flex-col items-center text-center">
        <div className="relative grid place-items-center">
          {/* Concentric rings around the seal */}
          <span
            aria-hidden
            className="border-secondary/30 dark:border-primary/30 absolute start-1/2 top-1/2 size-[150px] -translate-x-1/2 -translate-y-1/2 rounded-full border"
          />
          <span
            aria-hidden
            className="border-secondary/20 dark:border-primary/20 absolute start-1/2 top-1/2 size-[210px] -translate-x-1/2 -translate-y-1/2 rounded-full border"
          />
          <SealMark className="text-secondary dark:text-primary relative size-[76px] rotate-[-8deg] drop-shadow-[0_4px_16px_var(--color-secondary)]" />
        </div>

        <h2 className="font-display mt-10 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
          {t("finalCta.title")}
        </h2>
        <p className="text-muted-foreground mt-4 max-w-[52ch] text-balance sm:text-lg">
          {t("finalCta.description")}
        </p>

        <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          <CtaButton
            initialSession={session}
            className="h-11 px-6 text-sm font-medium sm:h-12 sm:px-7 sm:text-[15px]"
          />
          <Button
            variant="outline"
            render={<TurboLink href={pathsConfig.marketing.pricing} />}
            className="h-11 px-6 text-sm font-medium sm:h-12 sm:px-7 sm:text-[15px]"
          >
            {t("cta.pricing")}
          </Button>
        </div>

        <p className="text-muted-foreground mt-7 font-mono text-[11.5px]">
          {t("finalCta.note")}
        </p>
      </BlurFade>
    </Section>
  );
};
