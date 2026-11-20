import { redirect } from "next/navigation";

import { getTodayActionQueue, getUserStore } from "@workspace/api/nextjob";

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
import { TodayQueue } from "~/modules/nextjob/today-queue";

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

  const userId = session.user.id;
  const [{ actions, timeZone }, locale, { t }] = await Promise.all([
    withRequestWorkspace(userId, () => ({
      actions: getTodayActionQueue(userId),
      // Dates in the zone the candidate chose for notifications.
      timeZone: getUserStore(userId).notificationState.timeZone,
    })),
    getLocale(),
    getTranslation({ ns: "dashboard" }),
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
      <TodayQueue actions={actions} locale={locale} timeZone={timeZone} />
    </>
  );
}
