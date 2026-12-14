import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  getCareerWorkspace,
  getTodayDashboardForUser,
  hasVerifiedFactsForTailoring,
  listJobsWithFitForUser,
} from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { getOnboardingProgress } from "~/lib/nextjob/onboarding";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  FindJobsWorkspace,
  FindJobsWorkspaceSkeleton,
} from "~/modules/nextjob/find-jobs-workspace";

export const generateMetadata = getMetadata({
  title: "common:findJobs",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.jobs,
});

const parseOptionalNumber = (raw: string | string[] | undefined) => {
  const str = Array.isArray(raw) ? raw[0] : raw;
  if (!str) return undefined;
  const num = Number(str);
  return Number.isFinite(num) ? num : undefined;
};

const parseSingleString = (raw: string | string[] | undefined) =>
  Array.isArray(raw) ? raw[0] : raw;

async function FindJobsWorkspaceStream({
  userId,
  locale,
  searchParamsPromise,
}: {
  readonly userId: string;
  readonly locale: string;
  readonly searchParamsPromise: Promise<
    Record<string, string | string[] | undefined>
  >;
}) {
  const params = await searchParamsPromise;
  const salaryMin = parseOptionalNumber(params.salaryMin);
  const salaryMax = parseOptionalNumber(params.salaryMax);
  const maxExperienceYears = parseOptionalNumber(params.maxExperienceYears);

  const {
    initialJobs,
    unverifiedClaimsCount,
    jobsAllowedWithoutVerifiedFacts,
    onboardingProgress,
  } = await withRequestWorkspace(userId, () => {
    const dashboard = getTodayDashboardForUser(userId);
    return {
      initialJobs: listJobsWithFitForUser(userId, {
        search: parseSingleString(params.search),
        workMode: parseSingleString(params.workMode),
        employmentType: parseSingleString(params.employmentType),
        salaryMin: salaryMin && salaryMin > 0 ? salaryMin : undefined,
        salaryMax: salaryMax && salaryMax < 300_000 ? salaryMax : undefined,
        maxExperienceYears,
        sponsorshipOnly: parseSingleString(params.sponsorshipOnly) === "true",
        eligibility: parseSingleString(params.eligibility),
        savedOnly: parseSingleString(params.savedOnly) === "true",
      }),
      unverifiedClaimsCount: dashboard.metrics.claimsNeedingVerificationCount,
      jobsAllowedWithoutVerifiedFacts: hasVerifiedFactsForTailoring(userId)
        ? null
        : dashboard.applications.map(({ jobId }) => jobId),
      // Built here so the checklist paints without fetching /today, /career.
      onboardingProgress: getOnboardingProgress(
        dashboard,
        getCareerWorkspace(userId),
      ),
    };
  });

  return (
    <FindJobsWorkspace
      initialJobs={initialJobs}
      unverifiedClaimsCount={unverifiedClaimsCount}
      jobsAllowedWithoutVerifiedFacts={jobsAllowedWithoutVerifiedFacts}
      onboardingProgress={onboardingProgress}
      locale={locale}
    />
  );
}

export default async function FindJobsPage(props: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, locale] = await Promise.all([getSession(), getLocale()]);

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  return (
    <Suspense fallback={<FindJobsWorkspaceSkeleton />}>
      <FindJobsWorkspaceStream
        userId={session.user.id}
        locale={locale}
        searchParamsPromise={props.searchParams}
      />
    </Suspense>
  );
}
