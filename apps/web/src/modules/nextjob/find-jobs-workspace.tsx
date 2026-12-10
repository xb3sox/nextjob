"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";
import { useEffect, useId, useState } from "react";

import { track } from "@workspace/analytics-web";
import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Icons } from "@workspace/ui-web/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui-web/input-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui-web/sheet";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { Toggle } from "@workspace/ui-web/toggle";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import { pathsConfig } from "~/config/paths";
import {
  ConsentRequiredError,
  throwIfConsentRequired,
} from "~/lib/api/consent-required";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { TurboLink } from "~/modules/common/turbo-link";
import { TrustBadge, TrustScoreCard } from "~/modules/nextjob/trust-badge";

import { InlineNotice } from "./inline-notice";
import { InsightsDisclosure } from "./insights-disclosure";
import { OnboardingChecklist } from "./onboarding-checklist";
import { getPrepareApplicationFailure } from "./prepare-application";
import { ReceiptEmpty } from "./receipt-empty";
import { getSafeExternalUrl } from "./safe-url";
import { SalaryInsightsCard } from "./salary-insights-card";

import type { PrepareApplicationFailure } from "./prepare-application";
import type { jobWithFitSchema } from "@workspace/api/schema";
import type { TFunction } from "i18next";
import type * as z from "zod";

type JobWithFit = z.infer<typeof jobWithFitSchema>;

const jobQueryParsers = {
  search: parseAsString.withDefault(""),
  workMode: parseAsString.withDefault("all"),
  eligibility: parseAsString.withDefault("all"),
  savedOnly: parseAsBoolean.withDefault(false),
  sponsorshipOnly: parseAsBoolean.withDefault(false),
};

interface JobQueryFilters {
  readonly search: string;
  readonly workMode: string;
  readonly eligibility: string;
  readonly savedOnly: boolean;
  readonly sponsorshipOnly: boolean;
}

function buildJobsQueryParams(filters: JobQueryFilters): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.workMode !== "all") params.set("workMode", filters.workMode);
  if (filters.eligibility !== "all") {
    params.set("eligibility", filters.eligibility);
  }
  if (filters.savedOnly) {
    params.set("savedOnly", "true");
  }
  if (filters.sponsorshipOnly) {
    params.set("sponsorshipOnly", "true");
  }
  return params.toString();
}

async function requestFilteredJobs(
  queryParams: string,
  signal?: AbortSignal,
): Promise<JobWithFit[] | null> {
  const res = await fetch(`/api/nextjob/jobs?${queryParams}`, {
    cache: "no-store",
    signal,
  });
  await throwIfConsentRequired(res);
  if (!res.ok) return null;
  const data = (await res.json()) as { jobs: JobWithFit[] };
  return data.jobs;
}

const formatCompactSalary = (
  min: number | null,
  max: number | null,
  currency: string | null,
  locale: string,
  unknownCurrencyLabel: string,
): string | null => {
  if (!min && !max) return null;
  // Never invent a currency: show the original figures and say it is unknown.
  if (!currency) {
    const figures = [min, max]
      .filter((value): value is number => Boolean(value))
      .filter((value, index, all) => all.indexOf(value) === index)
      .map((value) => new Intl.NumberFormat(locale).format(value))
      .join(" - ");
    return `${figures} (${unknownCurrencyLabel})`;
  }
  const fmt = (val: number): string => {
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        notation: "compact",
        maximumFractionDigits: 0,
      }).format(val);
    } catch {
      // Fall through to the plain-code fallback for invalid currency codes.
    }
    return val >= 1000
      ? `${currency} ${Math.round(val / 1000)}k`
      : `${currency} ${val}`;
  };
  if (min && max && min !== max) return `${fmt(min)} - ${fmt(max)}/yr`;
  return `${fmt(min ?? max ?? 0)}/yr`;
};

const formatEmploymentType = (
  value: string,
  labels: Record<string, string>,
): string => labels[value] ?? value.replace(/_/g, "-");

const getEligibilityBadgeVariant = (
  status: JobWithFit["eligibilityStatus"],
) => {
  switch (status) {
    case "eligible":
      return "success";
    case "ineligible":
      return "destructive";
    default:
      // Not known yet: worth checking, not a failure.
      return "warning";
  }
};

type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

const getEligibilityLabel = (
  status: JobWithFit["eligibilityStatus"],
  t: TFunction<"dashboard">,
): string => {
  if (status === "eligible") return t("nextjob.findJobs.workspace.eligible");
  if (status === "ineligible") {
    return t("nextjob.findJobs.workspace.ineligible");
  }
  return t("nextjob.findJobs.workspace.needsReview");
};

const getWorkModeLabel = (
  mode: JobWithFit["workMode"],
  t: TFunction<"dashboard">,
): string =>
  mode === "any"
    ? t("nextjob.dashboard.workMode.flexible")
    : t(`nextjob.dashboard.workMode.${mode}`);

interface FindJobsWorkspaceProps {
  readonly initialJobs: JobWithFit[];
  readonly unverifiedClaimsCount?: number;
  readonly jobsAllowedWithoutVerifiedFacts: readonly string[] | null;
  readonly locale: string;
}

export const FindJobsWorkspace = ({
  initialJobs,
  unverifiedClaimsCount = 0,
  jobsAllowedWithoutVerifiedFacts,
  locale,
}: FindJobsWorkspaceProps) => {
  const router = useRouter();
  const { t } = useTranslation("dashboard");
  const { t: tCommon } = useTranslation("common");
  const [filters, setFilters] = useQueryStates(jobQueryParsers, {
    shallow: true,
    clearOnDefault: true,
  });

  const [searchInput, setSearchInput] = useState(filters.search);
  const [prevFilterSearch, setPrevFilterSearch] = useState(filters.search);
  const [inspectJob, setInspectJob] = useState<JobWithFit | null>(null);
  const [preparingJobId, setPreparingJobId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [mutationErrorMessage, setMutationErrorMessage] = useState<
    string | null
  >(null);
  const [prepareFailure, setPrepareFailure] = useState<
    PrepareApplicationFailure | { readonly kind: "network" } | null
  >(null);

  const resolvedLocale = resolveLocale(locale);
  const isArabic = resolvedLocale === "ar";
  const employmentTypeLabels: Record<string, string> = {
    "full-time": t("nextjob.findJobs.workspace.employmentTypes.full-time"),
    "part-time": t("nextjob.findJobs.workspace.employmentTypes.part-time"),
    contract: t("nextjob.findJobs.workspace.employmentTypes.contract"),
    internship: t("nextjob.findJobs.workspace.employmentTypes.internship"),
    temporary: t("nextjob.findJobs.workspace.employmentTypes.temporary"),
    freelance: t("nextjob.findJobs.workspace.employmentTypes.freelance"),
    permanent: t("nextjob.findJobs.workspace.employmentTypes.permanent"),
    other: t("nextjob.findJobs.workspace.employmentTypes.other"),
  };
  const filterError = t("nextjob.findJobs.workspace.filterError");
  const queryClient = useQueryClient();
  const queryParams = buildJobsQueryParams(filters);
  const safeInspectSourceUrl = inspectJob
    ? getSafeExternalUrl(inspectJob.sourceUrl)
    : null;
  const inspectKeywordGap = inspectJob?.fitAnalysis.keywordGap ?? null;
  const hasKeywordGapData =
    inspectKeywordGap !== null &&
    (inspectKeywordGap.matched.length > 0 ||
      inspectKeywordGap.missing.length > 0);

  if (filters.search !== prevFilterSearch) {
    setPrevFilterSearch(filters.search);
    setSearchInput(filters.search);
  }

  // Filter changes are debounced so typing fires one request, not one per key.
  const [debouncedQueryParams, setDebouncedQueryParams] = useState(queryParams);
  // The server rendered `initialJobs` for the first query only. Offering it
  // to any later cache entry (another filter, or the first one recreated
  // after garbage collection) showed that page-load snapshot, with saves
  // made since, as fresh data until the next request or a full reload.
  const [canSeedFromServer, setCanSeedFromServer] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQueryParams(queryParams);
      setCanSeedFromServer(false);
    }, 180);
    return () => clearTimeout(timer);
  }, [queryParams]);

  const jobsQueryKey = [
    "nextjob",
    "jobs",
    "list",
    debouncedQueryParams,
  ] as const;
  const jobsQuery = useQuery({
    queryKey: jobsQueryKey,
    queryFn: async ({ signal }) => {
      const nextJobs = await requestFilteredJobs(debouncedQueryParams, signal);
      if (!nextJobs) throw new Error("jobs-list-fetch-failed");
      return nextJobs;
    },
    initialData: canSeedFromServer ? initialJobs : undefined,
    refetchOnMount: "always",
    placeholderData: (previous) => previous,
    retry: false,
  });

  // Query failures derive at render (no effect-setState); mutation failures
  // are event-driven state. Mutations win so their specific copy isn't
  // clobbered by a background refetch.
  // A consent refusal is explained by the dashboard's own notice.
  const queryErrorMessage =
    jobsQuery.isError && !(jobsQuery.error instanceof ConsentRequiredError)
      ? jobsQuery.error instanceof TypeError
        ? t("nextjob.findJobs.workspace.connectionError")
        : filterError
      : null;
  const errorMessage = mutationErrorMessage ?? queryErrorMessage;

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/nextjob/jobs/sync", { method: "POST" });
      if (!res.ok) throw new Error("jobs-sync-failed");
      return (await res.json()) as {
        syncedSource: string;
        totalCatalogCount: number;
      };
    },
    onSuccess: (result) => {
      setBannerMessage(
        t("nextjob.findJobs.workspace.syncSuccess", {
          source: result.syncedSource,
          count: result.totalCatalogCount,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "jobs"] });
    },
    onError: (error) => {
      setMutationErrorMessage(
        error.message === "jobs-sync-failed"
          ? t("nextjob.findJobs.workspace.syncError")
          : t("nextjob.findJobs.workspace.syncNetworkError"),
      );
    },
  });

  // One save request per job at a time: a save and an unsave racing each
  // other could otherwise land in the wrong order and keep the stale state.
  const [pendingSaveJobIds, setPendingSaveJobIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  // Optimistic save: show the desired state instantly, reconcile with the
  // server's { isSaved } truth, roll back on failure. The desired state is
  // sent (not a toggle) so a retried request can never undo itself.
  const toggleSaveMutation = useMutation({
    mutationFn: async ({ jobId, saved }: { jobId: string; saved: boolean }) => {
      const res = await fetch("/api/nextjob/jobs/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, saved }),
      });
      if (!res.ok) throw new Error("jobs-save-failed");
      return (await res.json()) as { jobId: string; isSaved: boolean };
    },
    onMutate: async ({ jobId, saved }) => {
      await queryClient.cancelQueries({ queryKey: ["nextjob", "jobs"] });
      // Snapshot + write every cached filter-variant of the list, not the
      // render-closed key: the 180ms debounce may have changed
      // debouncedQueryParams since render.
      const snapshots = queryClient.getQueriesData<JobWithFit[]>({
        queryKey: ["nextjob", "jobs", "list"],
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<JobWithFit[]>(
          key,
          data.map((job) =>
            job.id === jobId ? { ...job, isSaved: saved } : job,
          ),
        );
      }
      return { snapshots };
    },
    onError: (error, _variables, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      setMutationErrorMessage(
        error.message === "jobs-save-failed"
          ? t("nextjob.findJobs.workspace.saveError")
          : t("nextjob.findJobs.workspace.saveNetworkError"),
      );
    },
    onSuccess: (result) => {
      track("job_saved", { jobId: result.jobId });
      setInspectJob((prev) =>
        prev?.id === result.jobId ? { ...prev, isSaved: result.isSaved } : prev,
      );
      for (const [key, data] of queryClient.getQueriesData<JobWithFit[]>({
        queryKey: ["nextjob", "jobs", "list"],
      })) {
        if (!data) continue;
        queryClient.setQueryData<JobWithFit[]>(
          key,
          data.map((job) =>
            job.id === result.jobId ? { ...job, isSaved: result.isSaved } : job,
          ),
        );
      }
      // Purge un-saved rows from a savedOnly view and refresh counts.
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "jobs"] });
    },
    onSettled: (_result, _error, { jobId }) => {
      setPendingSaveJobIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    },
  });

  const requestSave = (jobId: string, saved: boolean) => {
    if (pendingSaveJobIds.has(jobId)) return;
    setPendingSaveJobIds((prev) => new Set(prev).add(jobId));
    toggleSaveMutation.mutate({ jobId, saved });
  };

  const jobs = jobsQuery.data ?? initialJobs;
  // Loading chrome only on the genuine cold start (initialData shown, no
  // server data yet) — never on mount/filter background refetches, which
  // kept the old list dimmed and the Tailor CTAs disabled.
  const isLoading =
    jobsQuery.isFetching &&
    jobsQuery.dataUpdatedAt === 0 &&
    !jobsQuery.isPlaceholderData;
  const isSyncing = syncMutation.isPending;

  const needsVerifiedFacts = (jobId: string) =>
    jobsAllowedWithoutVerifiedFacts !== null &&
    !jobsAllowedWithoutVerifiedFacts.includes(jobId);
  const getPrepareDisabledReason = (job: JobWithFit) => {
    if (job.status === "expired") {
      return t("nextjob.findJobs.workspace.prepareExpired");
    }
    return needsVerifiedFacts(job.id)
      ? t("nextjob.findJobs.workspace.prepareVerifiedFacts")
      : undefined;
  };

  const handlePrepareApplication = async (jobId: string) => {
    if (preparingJobId !== null || needsVerifiedFacts(jobId)) return;
    setPreparingJobId(jobId);
    setBannerMessage(null);
    setMutationErrorMessage(null);
    setPrepareFailure(null);
    try {
      const res = await fetch("/api/nextjob/applications/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          language: resolvedLocale,
        }),
      });
      if (res.ok) {
        const result = (await res.json()) as {
          application?: { id: string };
        };
        const appId = result.application?.id;
        track("application_prepared", { jobId });
        router.refresh();
        router.push(
          appId
            ? `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(appId)}`
            : pathsConfig.dashboard.user.applications,
        );
      } else {
        const failure = await getPrepareApplicationFailure(res);
        setPrepareFailure(failure);
        if (failure.kind === "verifiedFactsRequired") router.refresh();
      }
    } catch {
      setPrepareFailure({ kind: "network" });
    } finally {
      setPreparingJobId(null);
    }
  };

  const handleResetFilters = () => {
    setSearchInput("");
    void setFilters({
      search: "",
      workMode: "all",
      eligibility: "all",
      savedOnly: false,
      sponsorshipOnly: false,
    });
  };

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.workMode !== "all" ||
    filters.eligibility !== "all" ||
    filters.savedOnly ||
    filters.sponsorshipOnly;

  const careerAction = (
    <Button
      size="sm"
      variant="outline"
      nativeButton={false}
      render={<TurboLink href={pathsConfig.dashboard.user.career} />}
    >
      {tCommon("myCareer")}
    </Button>
  );
  const prepareNotice = prepareFailure && (
    <InlineNotice
      tone="error"
      message={getPrepareFailureMessage(prepareFailure, t, resolvedLocale)}
      actions={
        prepareFailure.kind === "verifiedFactsRequired"
          ? careerAction
          : prepareFailure.kind === "quota" && (
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={
                  <TurboLink
                    href={pathsConfig.dashboard.user.settings.billing}
                  />
                }
              >
                {t("nextjob.findJobs.workspace.upgradeCta")}
              </Button>
            )
      }
      onDismiss={() => setPrepareFailure(null)}
      dismissLabel={t("nextjob.findJobs.workspace.dismissError")}
    />
  );

  return (
    <div className="flex w-full flex-col gap-6">
      {(unverifiedClaimsCount > 0 ||
        jobsAllowedWithoutVerifiedFacts !== null) && (
        <Alert variant="primary">
          <Icons.AlertCircle />
          <AlertTitle>
            {t(
              jobsAllowedWithoutVerifiedFacts !== null
                ? "nextjob.findJobs.workspace.prepareVerifiedFacts"
                : "nextjob.findJobs.workspace.updatesTitle",
            )}
          </AlertTitle>
          <AlertDescription className="flex w-full flex-wrap items-center justify-between gap-3">
            {unverifiedClaimsCount > 0 && (
              <span>
                {t("nextjob.findJobs.workspace.updatesDesc", {
                  count: unverifiedClaimsCount,
                })}
              </span>
            )}
            {jobsAllowedWithoutVerifiedFacts !== null ? (
              careerAction
            ) : (
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={<TurboLink href={pathsConfig.dashboard.user.career} />}
              >
                {t("nextjob.findJobs.workspace.reviewProfile")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <DashboardHeaderTitle>
              {t("nextjob.findJobs.workspace.pageTitle")}
            </DashboardHeaderTitle>
            <Badge variant="secondary" className="tabular-nums">
              {jobs.length}
            </Badge>
          </div>
          <DashboardHeaderDescription>
            {t("nextjob.findJobs.workspace.pageSubtitle")}
          </DashboardHeaderDescription>
        </div>

        {/* The page's one primary action: fetch new matches. */}
        <Button
          size="sm"
          disabled={isSyncing || preparingJobId !== null}
          onClick={() => syncMutation.mutate()}
        >
          {isSyncing ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Icons.Globe2 data-icon="inline-start" />
          )}
          <span>{t("nextjob.findJobs.workspace.refresh")}</span>
        </Button>
      </DashboardHeader>

      <OnboardingChecklist />

      {!inspectJob && prepareNotice}
      {errorMessage && (
        <InlineNotice
          tone="error"
          message={errorMessage}
          // Derived query errors self-clear on the next successful fetch;
          // only mutation errors are dismissible.
          onDismiss={
            mutationErrorMessage
              ? () => setMutationErrorMessage(null)
              : undefined
          }
          dismissLabel={t("nextjob.findJobs.workspace.dismissError")}
        />
      )}

      {bannerMessage && (
        <InlineNotice
          tone="info"
          message={bannerMessage}
          onDismiss={() => setBannerMessage(null)}
          dismissLabel={t("nextjob.findJobs.workspace.dismiss")}
        />
      )}

      {/* Compact Top Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <InputGroup className="min-w-[220px] flex-1">
          <InputGroupAddon align="inline-start">
            <Icons.Search />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t("nextjob.findJobs.workspace.searchAria")}
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              void setFilters({ search: val });
            }}
            placeholder={t("nextjob.findJobs.workspace.searchPlaceholder")}
          />
          {searchInput && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => {
                  setSearchInput("");
                  void setFilters({ search: "" });
                }}
                aria-label={t("nextjob.findJobs.workspace.clearSearch")}
              >
                <Icons.X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>

        <ToggleGroup
          aria-label={t("nextjob.findJobs.workspace.workModeAria")}
          variant="outline"
          size="sm"
          multiple={false}
          value={[filters.workMode]}
          onValueChange={(values) => {
            const next = values[0];
            if (next) void setFilters({ workMode: next });
          }}
        >
          <ToggleGroupItem value="all">
            {t("nextjob.findJobs.filterAll")}
          </ToggleGroupItem>
          <ToggleGroupItem value="remote">
            {t("nextjob.findJobs.remote")}
          </ToggleGroupItem>
          <ToggleGroupItem value="hybrid">
            {t("nextjob.findJobs.hybrid")}
          </ToggleGroupItem>
          <ToggleGroupItem value="on-site">
            {t("nextjob.findJobs.onsite")}
          </ToggleGroupItem>
        </ToggleGroup>

        <Toggle
          variant="outline"
          size="sm"
          pressed={filters.eligibility === "eligible"}
          onPressedChange={(pressed) =>
            void setFilters({ eligibility: pressed ? "eligible" : "all" })
          }
        >
          {t("nextjob.findJobs.workspace.eligibleOnly")}
        </Toggle>

        <Toggle
          variant="outline"
          size="sm"
          pressed={filters.savedOnly}
          onPressedChange={(pressed) => void setFilters({ savedOnly: pressed })}
        >
          <Icons.Bookmark data-icon="inline-start" />
          <span>{t("nextjob.findJobs.workspace.savedFilter")}</span>
        </Toggle>

        <Toggle
          variant="outline"
          size="sm"
          pressed={filters.sponsorshipOnly}
          onPressedChange={(pressed) =>
            void setFilters({ sponsorshipOnly: pressed })
          }
        >
          <Icons.Globe2 data-icon="inline-start" />
          <span>{t("nextjob.findJobs.workspace.sponsorshipFilter")}</span>
        </Toggle>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
          >
            {t("nextjob.findJobs.workspace.resetFilters")}
          </Button>
        )}
      </div>

      {/* Single-Column Job Rows */}
      {isLoading && jobs.length > 0 && (
        <Spinner className="text-muted-foreground size-4" />
      )}
      {jobs.length === 0 ? (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia>
              <ReceiptEmpty size={96} />
            </EmptyMedia>
            <EmptyTitle>
              {t("nextjob.findJobs.workspace.emptyTitle")}
            </EmptyTitle>
            <EmptyDescription>
              {t("nextjob.findJobs.workspace.emptyDesc")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm" onClick={handleResetFilters}>
              {t("nextjob.findJobs.workspace.resetFilters")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-4 transition-opacity duration-200",
            isLoading && "pointer-events-none opacity-50",
          )}
        >
          {jobs.map((job, index) => {
            const salary = formatCompactSalary(
              job.salaryMin,
              job.salaryMax,
              job.salaryCurrency,
              resolvedLocale,
              t("nextjob.findJobs.workspace.currencyUnknown"),
            );
            const primaryReason = job.fitAnalysis.whyMatches[0];
            // A blocker or deal-breaker outranks any match reason or score.
            const vetoReason = job.match.reasons.find(
              (reason) =>
                reason.kind === "blocker" || reason.kind === "deal_breaker",
            );
            const isPreparing = preparingJobId === job.id;
            const sourceUrl = job.lastVerifiedAt
              ? getSafeExternalUrl(job.sourceUrl)
              : null;

            return (
              <BlurFade key={job.id} delay={Math.min(index * 0.04, 0.24)}>
                <Card
                  className={cn(
                    "relative overflow-hidden",
                    job.overallScore >= 90 && "ring-primary/20 ring-1",
                  )}
                >
                  <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <CardTitle as="h2" className="text-base">
                        {job.title}
                      </CardTitle>
                      <CardDescription>
                        {job.company}
                        {job.location && ` · ${job.location}`}
                      </CardDescription>
                      {sourceUrl && (
                        <a
                          className="text-muted-foreground w-fit text-xs underline"
                          href={sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("nextjob.findJobs.workspace.originalPosting", {
                            source: job.sourceName,
                          })}
                        </a>
                      )}
                      {vetoReason && (
                        <p className="text-destructive flex items-start gap-1.5 text-sm font-medium">
                          <Icons.AlertCircle
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0"
                          />
                          {vetoReason.text}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                      {job.sponsorshipAvailable === true && (
                        <Badge variant="outline">
                          {t("nextjob.findJobs.workspace.sponsorshipBadge")}
                        </Badge>
                      )}
                      <Badge
                        variant={getEligibilityBadgeVariant(
                          job.eligibilityStatus,
                        )}
                      >
                        {getEligibilityLabel(job.eligibilityStatus, t)}
                      </Badge>
                      {job.fitAnalysis.credibility.trustScore && (
                        <TrustBadge
                          trustScore={job.fitAnalysis.credibility.trustScore}
                        />
                      )}
                      {/* A compact label, not a ring on every card: the
                          detail panel keeps the ring. */}
                      <span
                        className={cn(
                          "font-mono text-sm font-semibold tabular-nums",
                          job.overallScore >= 80
                            ? "text-success"
                            : "text-foreground",
                        )}
                      >
                        {t("nextjob.findJobs.workspace.matchRating", {
                          rating: job.match.rating,
                        })}
                        {" · "}
                        {t("nextjob.findJobs.workspace.fitLabel", {
                          score: job.overallScore,
                        })}
                      </span>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {job.workMode !== "any" && (
                        <Badge variant="outline">
                          {getWorkModeLabel(job.workMode, t)}
                        </Badge>
                      )}
                      {job.employmentType !== "unknown" && (
                        <Badge variant="outline" className="capitalize">
                          {formatEmploymentType(
                            job.employmentType,
                            employmentTypeLabels,
                          )}
                        </Badge>
                      )}
                      {salary && (
                        <Badge
                          variant="outline"
                          className="font-mono tabular-nums"
                        >
                          {salary}
                        </Badge>
                      )}
                      {job.requiredExperienceYears !== null && (
                        <Badge variant="outline" className="tabular-nums">
                          {t("nextjob.findJobs.workspace.yrsSuffix", {
                            years: job.requiredExperienceYears,
                          })}
                        </Badge>
                      )}
                    </div>

                    {primaryReason && (
                      <Trace>
                        <TraceLine>
                          <TraceIcon className="text-success">
                            <Icons.BadgeCheck />
                          </TraceIcon>
                          <TraceTitle>{primaryReason}</TraceTitle>
                        </TraceLine>
                      </Trace>
                    )}
                  </CardContent>

                  <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setInspectJob(job)}
                      >
                        {t("nextjob.findJobs.workspace.whyThisFits")}
                      </Button>
                      <Toggle
                        size="sm"
                        variant="outline"
                        pressed={job.isSaved}
                        disabled={pendingSaveJobIds.has(job.id)}
                        onPressedChange={() =>
                          requestSave(job.id, !job.isSaved)
                        }
                        // A toggle keeps one name; aria-pressed and the filled
                        // bookmark carry the state. The name starts with the
                        // visible label (WCAG 2.5.3) and names the job, so
                        // the save buttons of different jobs differ.
                        aria-label={t(
                          "nextjob.findJobs.workspace.saveJobAria",
                          {
                            title: job.title,
                          },
                        )}
                      >
                        <Icons.Bookmark
                          data-icon="inline-start"
                          className={job.isSaved ? "fill-current" : undefined}
                        />
                        <span>{t("nextjob.findJobs.workspace.save")}</span>
                      </Toggle>
                    </div>

                    {/* One primary action per page: a repeated row action
                        is outlined, never the indigo default (DESIGN.md). */}
                    <PrepareApplicationButton
                      variant="outline"
                      disabledReason={getPrepareDisabledReason(job)}
                      disabled={
                        preparingJobId !== null || isLoading || isSyncing
                      }
                      isPreparing={isPreparing}
                      onClick={() => void handlePrepareApplication(job.id)}
                    />
                  </CardFooter>
                </Card>
              </BlurFade>
            );
          })}
        </div>
      )}

      {/* Market context is secondary: collapsed after the job list. */}
      <InsightsDisclosure
        showLabel={t("nextjob.insights.show")}
        hideLabel={t("nextjob.insights.hide")}
      >
        <SalaryInsightsCard />
      </InsightsDisclosure>

      {/* Fit Breakdown Sheet */}
      <Sheet
        open={Boolean(inspectJob)}
        onOpenChange={(open) => {
          if (!open) setInspectJob(null);
        }}
      >
        <SheetContent
          side={isArabic ? "left" : "right"}
          className="w-full overflow-y-auto sm:max-w-lg"
        >
          {inspectJob && (
            <>
              <SheetHeader>
                <div className="flex items-start justify-between gap-3 pe-6">
                  <div className="flex flex-col gap-1">
                    <SheetTitle>{inspectJob.title}</SheetTitle>
                    <SheetDescription>
                      {[
                        inspectJob.company,
                        inspectJob.location,
                        inspectJob.workMode === "any"
                          ? ""
                          : getWorkModeLabel(inspectJob.workMode, t),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </SheetDescription>
                  </div>
                  <CircularProgress
                    value={inspectJob.overallScore}
                    size={46}
                    strokeWidth={4}
                    aria-label={t("nextjob.findJobs.workspace.matchScoreAria", {
                      score: inspectJob.overallScore,
                    })}
                    progressClassName={
                      inspectJob.overallScore >= 80
                        ? "text-success"
                        : "text-primary"
                    }
                    renderLabel={(v) => `${v}%`}
                  />
                </div>
              </SheetHeader>

              <div className="flex flex-col gap-4 px-4">
                {inspectJob.fitAnalysis.credibility.trustScore && (
                  <TrustScoreCard
                    postingFlags={inspectJob.postingFlags}
                    trustScore={inspectJob.fitAnalysis.credibility.trustScore}
                  />
                )}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                    <CardTitle className="text-sm">
                      {t("nextjob.findJobs.workspace.eligibilityHeading")}
                    </CardTitle>
                    <Badge
                      variant={getEligibilityBadgeVariant(
                        inspectJob.eligibilityStatus,
                      )}
                    >
                      {getEligibilityLabel(inspectJob.eligibilityStatus, t)}
                    </Badge>
                  </CardHeader>
                  <CardContent className="text-muted-foreground text-xs leading-relaxed">
                    {(inspectJob.eligibilityStatus === "ineligible"
                      ? inspectJob.fitAnalysis.applicationProcess.blockingReasons.join(
                          "; ",
                        )
                      : inspectJob.eligibilityStatus === "unknown"
                        ? inspectJob.fitAnalysis.applicationProcess.unknownReasons.join(
                            "; ",
                          )
                        : inspectJob.fitAnalysis.whyMatches[0]) ||
                      inspectJob.fitAnalysis.whyMatches[0] ||
                      inspectJob.fitAnalysis.applicationProcess.blockingReasons.join(
                        "; ",
                      ) ||
                      inspectJob.fitAnalysis.applicationProcess.unknownReasons.join(
                        "; ",
                      ) ||
                      t("nextjob.findJobs.workspace.eligibilityFallback", {
                        label: getEligibilityLabel(
                          inspectJob.eligibilityStatus,
                          t,
                        ),
                      })}
                  </CardContent>
                </Card>

                {inspectJob.fitAnalysis.whyMatches.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        {t("nextjob.findJobs.workspace.whyMatchesHeading")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs">
                      <Trace>
                        {inspectJob.fitAnalysis.whyMatches.map(
                          (reason, idx) => (
                            <TraceLine key={idx} className="text-xs">
                              <TraceIcon className="text-success">
                                <Icons.BadgeCheck />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {reason}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    </CardContent>
                  </Card>
                )}

                {inspectJob.fitAnalysis.requirementsMet.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        {t("nextjob.findJobs.workspace.requirementsMetHeading")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs">
                      <Trace>
                        {inspectJob.fitAnalysis.requirementsMet.map(
                          (req, idx) => (
                            <TraceLine key={idx} className="text-xs">
                              <TraceIcon className="text-primary">
                                <Icons.CheckCircle2 />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {req}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      {t(
                        "nextjob.findJobs.workspace.missingRequirementsHeading",
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs">
                    {inspectJob.fitAnalysis.missingRequired.length === 0 ? (
                      <Trace>
                        <TraceLine className="text-xs">
                          <TraceIcon className="text-success">
                            <Icons.CheckCircle2 />
                          </TraceIcon>
                          <TraceTitle className="overflow-visible whitespace-normal">
                            {t("nextjob.findJobs.workspace.allSkillsMatch")}
                          </TraceTitle>
                        </TraceLine>
                      </Trace>
                    ) : (
                      <Trace>
                        {inspectJob.fitAnalysis.missingRequired.map(
                          (gap, idx) => (
                            <TraceLine
                              key={idx}
                              status="error"
                              className="text-xs"
                            >
                              <TraceIcon>
                                <Icons.AlertCircle />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {gap}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    )}
                  </CardContent>
                </Card>

                {hasKeywordGapData && inspectKeywordGap && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        {t("nextjob.findJobs.workspace.keywordMatchHeading")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2 text-xs">
                      {inspectKeywordGap.matched.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-muted-foreground text-xs">
                            {t("nextjob.findJobs.workspace.matchedSkillsLabel")}
                            :
                          </span>
                          {inspectKeywordGap.matched.map((skill, sIdx) => (
                            <Badge
                              key={`${skill}-${sIdx}`}
                              variant="success"
                              className="text-xs"
                            >
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {inspectKeywordGap.missing.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-muted-foreground text-xs">
                            {t("nextjob.findJobs.workspace.missingSkillsLabel")}
                            :
                          </span>
                          {inspectKeywordGap.missing.map((skill, sIdx) => (
                            <Badge
                              key={`${skill}-${sIdx}`}
                              variant="destructive"
                              className="text-xs"
                            >
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      {t("nextjob.findJobs.workspace.roleOverviewHeading")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 text-xs">
                    <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                      {inspectJob.description}
                    </p>
                    {safeInspectSourceUrl && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-fit"
                        nativeButton={false}
                        render={
                          <a
                            href={safeInspectSourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t(
                              "nextjob.findJobs.workspace.originalPosting",
                              { source: inspectJob.sourceName },
                            )}
                          />
                        }
                      >
                        <span>
                          {t("nextjob.findJobs.workspace.originalPosting", {
                            source: inspectJob.sourceName,
                          })}
                        </span>
                        <Icons.ArrowUpRight data-icon="inline-end" />
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </div>

              {prepareNotice && <div className="px-4">{prepareNotice}</div>}

              <SheetFooter className="flex-row flex-wrap items-start gap-2 border-t">
                <PrepareApplicationButton
                  variant="default"
                  disabledReason={getPrepareDisabledReason(inspectJob)}
                  disabled={preparingJobId !== null || isLoading || isSyncing}
                  isPreparing={preparingJobId === inspectJob.id}
                  onClick={() => void handlePrepareApplication(inspectJob.id)}
                />
                {inspectJob.status !== "expired" &&
                  needsVerifiedFacts(inspectJob.id) &&
                  careerAction}
                <Button
                  variant="outline"
                  aria-pressed={inspectJob.isSaved}
                  disabled={pendingSaveJobIds.has(inspectJob.id)}
                  onClick={() =>
                    requestSave(inspectJob.id, !inspectJob.isSaved)
                  }
                >
                  {inspectJob.isSaved && (
                    <Icons.Check data-icon="inline-start" />
                  )}
                  <span>
                    {inspectJob.isSaved
                      ? t("nextjob.findJobs.workspace.saved")
                      : t("nextjob.findJobs.workspace.save")}
                  </span>
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

interface PrepareApplicationButtonProps {
  readonly variant: "outline" | "default";
  readonly disabledReason?: string;
  readonly disabled: boolean;
  readonly isPreparing: boolean;
  readonly onClick: () => void;
}

const PrepareApplicationButton = ({
  variant,
  disabledReason,
  disabled,
  isPreparing,
  onClick,
}: PrepareApplicationButtonProps) => {
  const { t } = useTranslation("dashboard");
  const reasonId = useId();
  const isPrimary = variant === "default";

  return (
    <div
      className={cn("flex flex-col gap-1", isPrimary ? "flex-1" : "items-end")}
    >
      <Button
        size={isPrimary ? "default" : "sm"}
        variant={variant}
        disabled={disabled || Boolean(disabledReason)}
        focusableWhenDisabled={Boolean(disabledReason)}
        className={disabledReason ? "cursor-not-allowed opacity-50" : undefined}
        aria-describedby={disabledReason ? reasonId : undefined}
        onClick={onClick}
      >
        {isPreparing && <Spinner data-icon="inline-start" />}
        <span>
          {isPreparing
            ? t("nextjob.findJobs.workspace.preparing")
            : t("nextjob.findJobs.workspace.tailorAndApply")}
        </span>
        {!isPrimary && !isPreparing && (
          <Icons.ArrowRight data-icon="inline-end" className="rtl:rotate-180" />
        )}
      </Button>
      {disabledReason && (
        <p id={reasonId} className="text-muted-foreground text-xs">
          {disabledReason}
        </p>
      )}
    </div>
  );
};

const getPrepareFailureMessage = (
  failure: PrepareApplicationFailure | { readonly kind: "network" },
  t: TFunction<"dashboard">,
  locale: SupportedLocale,
) => {
  switch (failure.kind) {
    case "verifiedFactsRequired":
      return t("nextjob.findJobs.workspace.prepareVerifiedFacts");
    case "quota":
      return failure.remaining === null
        ? t("nextjob.findJobs.workspace.prepareQuotaUnavailable")
        : t("nextjob.findJobs.workspace.prepareQuotaError", {
            remaining: new Intl.NumberFormat(locale).format(failure.remaining),
          });
    case "network":
      return t("nextjob.findJobs.workspace.prepareNetworkError");
    case "unexpected":
      return t("nextjob.findJobs.workspace.prepareError");
  }
};

export const FindJobsWorkspaceSkeleton = () => {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-8 w-24" />
      </div>

      <div className="flex flex-wrap gap-2.5">
        <Skeleton className="h-9 min-w-[220px] flex-1" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-8 w-28" />
      </div>

      <div className="flex flex-col gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row justify-between gap-3">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-3.5 w-36" />
              </div>
              <Skeleton className="h-6 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-4 w-full" />
            </CardContent>
            <CardFooter className="flex justify-between border-t pt-4">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-8 w-32" />
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
};
