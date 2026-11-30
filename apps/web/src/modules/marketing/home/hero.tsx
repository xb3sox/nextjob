import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { FlowDemo } from "~/modules/marketing/home/flow-demo";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section } from "~/modules/marketing/layout/section";

import type { FlowDemoText } from "~/modules/marketing/home/flow-demo";

// Proper nouns; identical in every locale, so they stay out of translations.
const PLATFORMS = [
  "Greenhouse",
  "Lever",
  "Workday",
  "Ashby",
  "LinkedIn",
  "Indeed",
] as const;

export const Hero = async () => {
  const { t } = await getTranslation({ ns: ["common", "marketing"] });
  const session = await getSession();

  const demo: FlowDemoText = {
    label: t("hero.demo.label"),
    sample: t("hero.demo.sample"),
    role: t("hero.demo.role"),
    pause: t("hero.demo.pause"),
    play: t("hero.demo.play"),
    steps: {
      scan: {
        label: t("hero.demo.scan.label"),
        lines: [
          t("hero.demo.scan.line1"),
          t("hero.demo.scan.line2"),
          t("hero.demo.scan.line3"),
        ],
        status: t("hero.demo.scan.status"),
      },
      match: {
        label: t("hero.demo.match.label"),
        score: t("hero.demo.match.score"),
        scoreLabel: t("hero.demo.match.scoreLabel"),
        strengths: [
          t("hero.demo.match.strength1"),
          t("hero.demo.match.strength2"),
        ],
        gap: t("hero.demo.match.gap"),
      },
      tailor: {
        label: t("hero.demo.tailor.label"),
        removed: t("hero.demo.tailor.removed"),
        added: t("hero.demo.tailor.added"),
        stamp: t("hero.demo.tailor.stamp"),
      },
      approve: {
        label: t("hero.demo.approve.label"),
        resume: t("hero.demo.approve.resume"),
        answers: t("hero.demo.approve.answers"),
        letter: t("hero.demo.approve.letter"),
        status: t("hero.demo.approve.status"),
        action: t("hero.demo.approve.action"),
      },
      receipt: {
        label: t("hero.demo.receipt.label"),
        sentLabel: t("hero.demo.receipt.sentLabel"),
        sentValue: t("hero.demo.receipt.sentValue"),
        digestLabel: t("hero.demo.receipt.digestLabel"),
        digestValue: t("hero.demo.receipt.digestValue"),
        status: t("hero.demo.receipt.status"),
      },
    },
  };

  return (
    <Section id="hero" className="items-start! py-14! sm:py-20! lg:py-28!">
      <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        <div className="flex flex-col items-start">
          <div>
            <h1 className="text-[clamp(2.25rem,1.5rem+3vw,3.75rem)] leading-[1.04] font-semibold tracking-tighter text-balance">
              {t("hero.headline.lead")}{" "}
              <span className="text-brass-ink dark:text-brass-bright">
                {t("hero.headline.accent")}
              </span>
            </h1>
          </div>

          <div>
            <p className="text-muted-foreground mt-6 max-w-[50ch] text-base leading-relaxed text-pretty sm:text-lg">
              {t("hero.description")}
            </p>
          </div>

          <div className="w-full">
            <div className="mt-8">
              <CtaButton
                initialSession={session}
                className="h-12 px-7 text-[15px] font-medium"
              />
            </div>
            <p className="text-muted-foreground mt-4 text-sm">
              <TurboLink
                href={pathsConfig.marketing.preview}
                className="text-foreground inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
              >
                {t("hero.previewCta")}
                <Icons.ArrowRight
                  className="size-3.5 rtl:rotate-180"
                  aria-hidden
                />
              </TurboLink>{" "}
              {t("hero.note")}
            </p>
          </div>

          <div>
            <p className="text-muted-foreground mt-10 text-sm">
              {t("hero.platforms")}
              <span className="text-foreground mt-1 block">
                <bdi dir="ltr">{PLATFORMS.join(" · ")}</bdi>
              </span>
            </p>
          </div>
        </div>

        <div className="w-full">
          <FlowDemo text={demo} />
        </div>
      </div>
    </Section>
  );
};
