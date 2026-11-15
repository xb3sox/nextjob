import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  hydrateWorkspaceFromPostgres,
  listInterviewStories,
  listMockSessions,
} from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import {
  InterviewPrepWorkspace,
  InterviewPrepWorkspaceSkeleton,
} from "~/modules/nextjob/interview-prep-workspace";

export const generateMetadata = getMetadata({
  title: "common:interviewPrep",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.interview,
});

export default async function InterviewPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  await hydrateWorkspaceFromPostgres(session.user.id);

  const initialStories = listInterviewStories(session.user.id);
  const initialSessions = listMockSessions(session.user.id);

  return (
    <Suspense fallback={<InterviewPrepWorkspaceSkeleton />}>
      <InterviewPrepWorkspace
        locale={await getLocale()}
        initialSessions={initialSessions}
        initialStories={initialStories}
      />
    </Suspense>
  );
}
