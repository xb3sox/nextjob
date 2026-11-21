import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section } from "~/modules/marketing/layout/section";

export const FinalCta = async () => {
  const { t } = await getTranslation({ ns: ["common", "marketing"] });
  const session = await getSession();

  return (
    <Section id="cta" className="items-start! border-t py-20! md:py-28!">
      <BlurFade
        inView
        className="flex w-full flex-col items-start gap-8 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="max-w-2xl">
          <h2 className="text-[clamp(2rem,1.5rem+2vw,3rem)] leading-[1.05] font-semibold tracking-tighter text-balance">
            {t("finalCta.title")}
          </h2>
          <p className="text-muted-foreground mt-4 text-lg text-pretty">
            {t("finalCta.description")}
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <CtaButton
            initialSession={session}
            className="h-12 px-7 text-[15px] font-medium"
          />
          <Button
            variant="outline"
            render={<TurboLink href={pathsConfig.marketing.preview} />}
            className="h-12 px-7 text-[15px] font-medium"
          >
            {t("hero.previewCta")}
            <Icons.ArrowRight className="rtl:rotate-180" aria-hidden />
          </Button>
        </div>
      </BlurFade>
    </Section>
  );
};
