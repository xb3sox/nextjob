import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  listInterviewStories,
  listMockSessions,
  listUpcomingInterviews,
} from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  InterviewPrepWorkspace,
  InterviewPrepWorkspaceSkeleton,
} from "~/modules/nextjob/interview-prep-workspace";

export const generateMetadata = getMetadata({
  title: "common:interviewPrep",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.interview,
});

async function InterviewPrepWorkspaceStream({
  userId,
}: {
  readonly userId: string;
}) {
  const [locale, { initialStories, initialSessions, initialUpcoming }] =
    await Promise.all([
      getLocale(),
      withRequestWorkspace(userId, () => ({
        initialStories: listInterviewStories(userId),
        initialSessions: listMockSessions(userId),
        initialUpcoming: listUpcomingInterviews(userId),
      })),
    ]);

  return (
    <InterviewPrepWorkspace
      locale={locale}
      initialSessions={initialSessions}
      initialUpcoming={initialUpcoming}
      initialStories={initialStories}
    />
  );
}

export default async function InterviewPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  return (
    <Suspense fallback={<InterviewPrepWorkspaceSkeleton />}>
      <InterviewPrepWorkspaceStream userId={session.user.id} />
    </Suspense>
  );
}
