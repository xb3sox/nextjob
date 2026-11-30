import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getTodayDashboardForUser } from "@workspace/api/nextjob";
import { logger } from "@workspace/shared/logger";
import { Icons } from "@workspace/ui-web/icons";
import { SidebarInset, SidebarProvider } from "@workspace/ui-web/sidebar";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import { DashboardActionBar } from "~/modules/common/layout/dashboard/action-bar";
import { DashboardInset } from "~/modules/common/layout/dashboard/inset";
import { DashboardSidebar } from "~/modules/common/layout/dashboard/sidebar/index";
import { DashboardSidebarSkeleton } from "~/modules/common/layout/dashboard/sidebar/skeleton";
import { ConsentStep } from "~/modules/nextjob/consent-step";

import type {
  Menu,
  SidebarCounts,
} from "~/modules/common/layout/dashboard/sidebar/types";

// Five primary destinations at most (DESIGN.md): the job-search loop first,
// everything else under "more" and "account". Badges show real counts only.
const menu: Menu = [
  {
    label: "platform",
    items: [
      {
        title: "today",
        href: pathsConfig.dashboard.user.index,
        icon: <Icons.Home />,
      },
      {
        title: "findJobs",
        href: pathsConfig.dashboard.user.jobs,
        icon: <Icons.Briefcase />,
        badgeKey: "suitableJobsCount",
      },
      {
        title: "applications",
        href: pathsConfig.dashboard.user.applications,
        icon: <Icons.FileText />,
        badgeKey: "applicationsReadyForApprovalCount",
      },
      {
        title: "myCareer",
        href: pathsConfig.dashboard.user.career,
        icon: <Icons.UserRound />,
        badgeKey: "claimsNeedingVerificationCount",
      },
      {
        title: "interviewPrep",
        href: pathsConfig.dashboard.user.interview,
        icon: <Icons.GraduationCap />,
        badgeKey: "upcomingInterviewsCount",
      },
    ],
  },
  {
    label: "more",
    items: [
      {
        title: "networking",
        href: pathsConfig.dashboard.user.network,
        icon: <Icons.UsersRound />,
      },
    ],
  },
  {
    label: "account",
    items: [
      {
        title: "settings",
        href: pathsConfig.dashboard.user.settings.index,
        icon: <Icons.Settings />,
        menu: [
          {
            items: [
              {
                title: "general",
                href: pathsConfig.dashboard.user.settings.index,
                icon: <Icons.Settings />,
              },
              {
                title: "security",
                href: pathsConfig.dashboard.user.settings.security,
                icon: <Icons.Lock />,
              },
              {
                title: "billing",
                href: pathsConfig.dashboard.user.settings.billing,
                icon: <Icons.CreditCard />,
              },
            ],
          },
        ],
      },
    ],
  },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = await getTranslation({ ns: "common" });

  return (
    <SidebarProvider>
      <a
        href="#main"
        className="bg-background focus-visible:ring-ring sr-only z-50 rounded-md px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus-visible:ring-2"
      >
        {t("skipToContent")}
      </a>
      <Suspense fallback={<DashboardSidebarSkeleton />}>
        <AuthenticatedSidebar />
      </Suspense>
      <SidebarInset id="main" tabIndex={-1} className="outline-none">
        <DashboardActionBar menu={menu} />
        <DashboardInset>
          {/* First, so a "processing is off" notice sits above the page. */}
          <ConsentStep />
          {children}
        </DashboardInset>
      </SidebarInset>
    </SidebarProvider>
  );
}

const getSidebarCountsSafe = async (
  userId: string,
): Promise<SidebarCounts | undefined> => {
  try {
    const dashboard = await withRequestWorkspace(userId, () =>
      getTodayDashboardForUser(userId),
    );
    return {
      suitableJobsCount: dashboard.metrics.suitableJobsCount,
      applicationsReadyForApprovalCount:
        dashboard.metrics.applicationsReadyForApprovalCount +
        dashboard.metrics.uncertainSubmissionsCount,
      claimsNeedingVerificationCount:
        dashboard.metrics.claimsNeedingVerificationCount,
      uncertainSubmissionsCount: dashboard.metrics.uncertainSubmissionsCount,
      upcomingInterviewsCount: dashboard.metrics.upcomingInterviewsCount,
    };
  } catch (error) {
    logger.error("Failed to compute sidebar metrics", { userId, error });
    return undefined;
  }
};

async function AuthenticatedSidebar() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;
  const counts = await getSidebarCountsSafe(user.id);

  return <DashboardSidebar user={user} menu={menu} counts={counts} />;
}
