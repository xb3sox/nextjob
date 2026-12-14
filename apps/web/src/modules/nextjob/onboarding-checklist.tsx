"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { track } from "@workspace/analytics-web";
import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

import type { TFunction } from "i18next";
import type {
  OnboardingProgress,
  OnboardingStepId,
} from "~/lib/nextjob/onboarding";

/**
 * localStorage flag persisting the manual dismissal across sessions.
 * The card also auto-hides permanently once every step is complete.
 */
const ONBOARDING_DISMISSED_KEY = "nextjob:onboarding-dismissed";

interface OnboardingStep {
  readonly id: OnboardingStepId;
  readonly label: string;
  readonly linkLabel: string | null;
  readonly href: string | null;
  readonly isDone: boolean;
}

// The flag only changes through this card, which tracks that in state.
const subscribeToNothing = () => () => undefined;

const readPersistedDismissal = () => {
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === "1";
  } catch {
    // Storage unavailable (private mode etc.) — show the card.
    return false;
  }
};

const buildSteps = (
  progress: OnboardingProgress,
  t: TFunction<"dashboard">,
): OnboardingStep[] => [
  {
    id: "import",
    label: t("nextjob.onboarding.checklist.importHistory"),
    linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
    href: pathsConfig.dashboard.user.career,
    isDone: progress.import,
  },
  {
    id: "review",
    label: t("nextjob.onboarding.checklist.reviewClaims"),
    linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
    href: pathsConfig.dashboard.user.career,
    isDone: progress.review,
  },
  {
    id: "preferences",
    label: t("nextjob.onboarding.checklist.setPreferences"),
    linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
    href: `${pathsConfig.dashboard.user.career}#work-preferences`,
    isDone: progress.preferences,
  },
  {
    id: "application",
    label: t("nextjob.onboarding.checklist.prepareApplication"),
    // The action lives on this page, so no link is rendered.
    linkLabel: null,
    href: null,
    isDone: progress.application,
  },
];

interface OnboardingChecklistProps {
  /** Step completion built on the server (see getOnboardingProgress). */
  readonly progress: OnboardingProgress;
}

export const OnboardingChecklist = ({ progress }: OnboardingChecklistProps) => {
  const { t } = useTranslation("dashboard");

  // Hidden on the server so the card never flashes before localStorage is
  // read on the client.
  const isPersistedDismissed = useSyncExternalStore(
    subscribeToNothing,
    readPersistedDismissal,
    () => true,
  );
  const [isDismissedNow, setIsDismissedNow] = useState(false);
  const isDismissed = isPersistedDismissed || isDismissedNow;

  const steps = buildSteps(progress, t);
  const doneCount = steps.filter((step) => step.isDone).length;
  const isComplete = doneCount === steps.length;

  // Step completion is reported once per mount, only while the checklist is
  // actually rendered (never for dismissed or fully complete cards).
  const hasTrackedStepsRef = useRef(false);

  useEffect(() => {
    if (isDismissed || isComplete || hasTrackedStepsRef.current) {
      return;
    }
    hasTrackedStepsRef.current = true;
    steps.forEach((step) => {
      if (step.isDone) {
        track("onboarding_step_completed", { step: step.id });
      }
    });
  }, [isDismissed, isComplete, steps]);

  const handleDismiss = () => {
    track("onboarding_dismissed");
    setIsDismissedNow(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
    } catch {
      // Storage unavailable — dismissal applies to this session only.
    }
  };

  if (isDismissed || isComplete) {
    return null;
  }

  return (
    <BlurFade>
      <Card className="bg-card/60 py-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-4">
          <CardTitle
            as="h2"
            className="flex items-center gap-2 text-sm font-medium"
          >
            <Icons.Sparkles
              className="text-primary size-4"
              aria-hidden="true"
            />
            <span>{t("nextjob.onboarding.checklist.title")}</span>
          </CardTitle>
          <div className="flex items-center gap-2">
            <span
              className="text-muted-foreground text-xs tabular-nums"
              aria-hidden="true"
            >
              {t("nextjob.onboarding.checklist.progressCount", {
                done: doneCount,
                total: steps.length,
              })}
            </span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={handleDismiss}
              aria-label={t("nextjob.onboarding.checklist.dismissAria")}
            >
              <Icons.X />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3 px-4">
          <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-5 sm:gap-y-2">
            {steps.map((step) => (
              <li
                key={step.id}
                className="flex min-w-0 items-center gap-2 text-sm"
              >
                {step.isDone ? (
                  <Icons.CircleCheck
                    className="text-success size-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Icons.Circle
                    className="text-muted-foreground/60 size-4 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={cn(
                    "min-w-0 truncate",
                    step.isDone && "text-muted-foreground",
                  )}
                >
                  {step.label}
                  {/* The icon is decorative; this says the step's state. */}
                  <span className="sr-only">
                    {" "}
                    (
                    {step.isDone
                      ? t("nextjob.onboarding.checklist.stepDone")
                      : t("nextjob.onboarding.checklist.stepTodo")}
                    )
                  </span>
                </span>
                {step.href && step.linkLabel && !step.isDone ? (
                  <TurboLink
                    href={step.href}
                    className="text-primary shrink-0 text-xs font-medium underline-offset-4 hover:underline focus-visible:underline"
                  >
                    {step.linkLabel}
                  </TurboLink>
                ) : null}
              </li>
            ))}
          </ul>

          <Progress
            value={(doneCount / steps.length) * 100}
            className="h-1"
            aria-label={t("nextjob.onboarding.checklist.progressAria")}
          />
        </CardContent>
      </Card>
    </BlurFade>
  );
};
