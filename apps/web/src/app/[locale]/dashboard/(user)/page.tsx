import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  getTodayActionQueue,
  getTodaySetup,
  getUserStore,
} from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale, getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { OnboardingChecklist } from "~/modules/nextjob/onboarding-checklist";
import { TodayQueue, TodayQueueSkeleton } from "~/modules/nextjob/today-queue";

export const generateMetadata = getMetadata({
  title: "common:today",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.index,
});

/** Today: what needs the candidate now, most urgent first. */
export default async function TodayPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const [{ t }, { t: tCommon }] = await Promise.all([
    getTranslation({ ns: "dashboard" }),
    getTranslation({ ns: "common" }),
  ]);

  return (
    <>
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <DashboardHeaderTitle>
            {t("nextjob.today.title")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("nextjob.today.description")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      {/* The header shows at once; the queue streams in behind rows. */}
      <Suspense fallback={<TodayQueueSkeleton label={tCommon("loading")} />}>
        <TodayQueueStream userId={session.user.id} />
      </Suspense>
    </>
  );
}

async function TodayQueueStream({ userId }: { readonly userId: string }) {
  const [{ actions, setup, timeZone }, locale] = await Promise.all([
    withRequestWorkspace(userId, () => ({
      actions: getTodayActionQueue(userId),
      setup: getTodaySetup(userId),
      // Dates in the zone the candidate chose for notifications.
      timeZone: getUserStore(userId).notificationState.timeZone,
    })),
    getLocale(),
  ]);

  // First run: setup leads; the queue follows only when it has something,
  // so a new candidate is never told they are caught up.
  if (setup) {
    return (
      <div className="flex flex-col gap-4">
        <OnboardingChecklist setup={setup} />
        {actions.length > 0 ? (
          <TodayQueue actions={actions} locale={locale} timeZone={timeZone} />
        ) : null}
      </div>
    );
  }

  return <TodayQueue actions={actions} locale={locale} timeZone={timeZone} />;
}
