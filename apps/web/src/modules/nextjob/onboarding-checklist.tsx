import { cn } from "@workspace/ui";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

import type { TodaySetup, TodaySetupStepId } from "@workspace/api/nextjob";

/** Where each step is done, and the words for it. */
const STEP_CONTENT = {
  import: {
    label: "nextjob.onboarding.checklist.importHistory",
    linkLabel: "nextjob.onboarding.checklist.careerLinkLabel",
    href: pathsConfig.dashboard.user.career,
  },
  review: {
    label: "nextjob.onboarding.checklist.reviewClaims",
    linkLabel: "nextjob.onboarding.checklist.careerLinkLabel",
    href: pathsConfig.dashboard.user.career,
  },
  preferences: {
    label: "nextjob.onboarding.checklist.setPreferences",
    linkLabel: "nextjob.onboarding.checklist.careerLinkLabel",
    href: `${pathsConfig.dashboard.user.career}#work-preferences`,
  },
  application: {
    label: "nextjob.onboarding.checklist.prepareApplication",
    linkLabel: "nextjob.today.emptyCta",
    href: pathsConfig.dashboard.user.jobs,
  },
} as const satisfies Record<
  TodaySetupStepId,
  { label: string; linkLabel: string; href: string }
>;

/**
 * First-run setup on Today: the next step to do, with one link to where it
 * is done, and the other steps with their state. Server-rendered from
 * getTodaySetup; nothing is fetched in the browser.
 */
export const OnboardingChecklist = async ({
  setup,
}: {
  readonly setup: TodaySetup;
}) => {
  const { t } = await getTranslation({ ns: "dashboard" });
  const { steps } = setup;
  const doneCount = steps.filter((step) => step.isDone).length;
  const next = steps.find((step) => !step.isDone);

  return (
    <section
      aria-labelledby="today-setup"
      className="border-border flex flex-col gap-4 rounded-xl border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="today-setup"
          className="flex items-center gap-2 text-base font-semibold"
        >
          <Icons.Sparkles className="text-primary size-4" aria-hidden />
          {t("nextjob.onboarding.checklist.title")}
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">
          {t("nextjob.onboarding.checklist.progressCount", {
            done: doneCount,
            total: steps.length,
          })}
        </span>
      </div>

      <Progress
        value={(doneCount / steps.length) * 100}
        className="h-1"
        aria-label={t("nextjob.onboarding.checklist.progressAria")}
      />

      {next ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium">{t(STEP_CONTENT[next.id].label)}</p>
          <TurboLink
            href={STEP_CONTENT[next.id].href}
            className={buttonVariants({ size: "sm" })}
          >
            {t(STEP_CONTENT[next.id].linkLabel)}
            <Icons.ArrowRight className="rtl:rotate-180" aria-hidden />
          </TurboLink>
        </div>
      ) : null}

      <ol className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-5">
        {steps.map((step) => (
          <li key={step.id} className="flex min-w-0 items-center gap-2 text-sm">
            {step.isDone ? (
              <Icons.CircleCheck
                className="text-success size-4 shrink-0"
                aria-hidden
              />
            ) : (
              <Icons.Circle
                className="text-muted-foreground size-4 shrink-0"
                aria-hidden
              />
            )}
            <span
              className={cn(
                "min-w-0",
                step.isDone && "text-muted-foreground",
                step.id === next?.id && "font-medium",
              )}
            >
              {t(STEP_CONTENT[step.id].label)}
              {/* The icon is decorative; this says the step's state. */}
              <span className="sr-only">
                {" ("}
                {step.isDone
                  ? t("nextjob.onboarding.checklist.stepDone")
                  : t("nextjob.onboarding.checklist.stepTodo")}
                {")"}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};
