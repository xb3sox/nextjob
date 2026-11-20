"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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

import type {
  careerWorkspaceResponseSchema,
  todayDashboardResponseSchema,
} from "@workspace/api/schema";
import type { TFunction } from "i18next";
import type * as z from "zod";

type TodayDashboard = z.infer<typeof todayDashboardResponseSchema>;
type CareerWorkspace = z.infer<typeof careerWorkspaceResponseSchema>;

/**
 * localStorage flag persisting the manual dismissal across sessions.
 * The card also auto-hides permanently once every step is complete.
 */
const ONBOARDING_DISMISSED_KEY = "nextjob:onboarding-dismissed";

interface OnboardingStep {
  readonly id: "import" | "review" | "preferences" | "application";
  readonly label: string;
  readonly linkLabel: string | null;
  readonly href: string | null;
  readonly isDone: boolean;
}

/**
 * Signal mapping (see packages/api/src/modules/nextjob/router.ts:
 * GET /today and GET /career):
 * - import: career `evidence.length > 0` — career evidence records are only
 *   created by career-history imports. Falls back to a TODAY-proxy
 *   (documents/pending claims) when the career payload is unavailable,
 *   because TODAY alone cannot distinguish "verified everything" from
 *   "never imported".
 * - review: TODAY `metrics.claimsNeedingVerificationCount === 0` (unsliced
 *   server count) AND at least one `verified` claim from the career payload.
 * - preferences: TODAY `preferences.targetRoles.length > 0`.
 * - application: TODAY `applications.length > 0`.
 */
const computeSteps = (
  today: TodayDashboard,
  career: CareerWorkspace | null,
  t: TFunction<"dashboard">,
): OnboardingStep[] => {
  const pendingClaimsCount = today.metrics.claimsNeedingVerificationCount;
  const hasCareerPayload = career !== null;
  const verifiedClaimsCount = career
    ? career.claims.filter((claim) => claim.verificationStatus === "verified")
        .length
    : 0;

  // Approximate fallbacks when only the TODAY payload resolved.
  const hasProfileProxy =
    today.documents.length > 0 || today.applications.length > 0;

  return [
    {
      id: "import",
      label: t("nextjob.onboarding.checklist.importHistory"),
      linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
      href: pathsConfig.dashboard.user.career,
      isDone: hasCareerPayload
        ? career.evidence.length > 0
        : today.documents.length > 0 || pendingClaimsCount > 0,
    },
    {
      id: "review",
      label: t("nextjob.onboarding.checklist.reviewClaims"),
      linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
      href: pathsConfig.dashboard.user.career,
      isDone:
        pendingClaimsCount === 0 &&
        (hasCareerPayload ? verifiedClaimsCount > 0 : hasProfileProxy),
    },
    {
      id: "preferences",
      label: t("nextjob.onboarding.checklist.setPreferences"),
      linkLabel: t("nextjob.onboarding.checklist.careerLinkLabel"),
      href: `${pathsConfig.dashboard.user.career}#work-preferences`,
      isDone: today.preferences.targetRoles.length > 0,
    },
    {
      id: "application",
      label: t("nextjob.onboarding.checklist.prepareApplication"),
      // The action lives on this page, so no link is rendered.
      linkLabel: null,
      href: null,
      isDone: today.applications.length > 0,
    },
  ];
};

export const OnboardingChecklist = () => {
  const { t } = useTranslation("dashboard");

  const [payload, setPayload] = useState<{
    today: TodayDashboard;
    career: CareerWorkspace | null;
  } | null>(null);
  // Starts dismissed so the card never flashes before localStorage and the
  // payload resolve.
  const [isDismissed, setIsDismissed] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      // Resolve the persisted dismissal alongside the remote signals; both
      // state updates land in the same async continuation so the card never
      // flashes while loading.
      let persistedDismissed = false;
      try {
        persistedDismissed =
          window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === "1";
      } catch {
        // Storage unavailable (private mode etc.) — show the card.
      }
      try {
        const [todayResponse, careerResponse] = await Promise.all([
          fetch("/api/nextjob/today", {
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          }),
          fetch("/api/nextjob/career", {
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          }),
        ]);
        if (cancelled || controller.signal.aborted) return;
        // Primary payload failed — hide the card entirely, never block the
        // jobs grid.
        if (!todayResponse.ok) return;
        const today = (await todayResponse.json()) as TodayDashboard;
        const career = careerResponse.ok
          ? ((await careerResponse.json()) as CareerWorkspace)
          : null;
        if (cancelled || controller.signal.aborted) return;
        setIsDismissed(persistedDismissed);
        setPayload({ today, career });
      } catch {
        // Network error or aborted request — keep the card hidden.
      }
    };

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const steps = useMemo(
    () => (payload ? computeSteps(payload.today, payload.career, t) : []),
    [payload, t],
  );
  const doneCount = steps.filter((step) => step.isDone).length;
  const isComplete = payload !== null && doneCount === steps.length;

  // Step completion is reported once per mount, only while the checklist is
  // actually rendered (never for dismissed or fully complete cards).
  const hasTrackedStepsRef = useRef(false);

  useEffect(() => {
    if (payload === null || isDismissed || isComplete) {
      return;
    }
    if (hasTrackedStepsRef.current) {
      return;
    }
    hasTrackedStepsRef.current = true;
    steps.forEach((step) => {
      if (step.isDone) {
        track("onboarding_step_completed", { step: step.id });
      }
    });
  }, [payload, isDismissed, isComplete, steps]);

  const handleDismiss = () => {
    track("onboarding_dismissed");
    setIsDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
    } catch {
      // Storage unavailable — dismissal applies to this session only.
    }
  };

  if (payload === null || isDismissed || isComplete) {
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
