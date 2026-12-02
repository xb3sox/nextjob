import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getUserStore, listApplicationsForUser } from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  ApplicationsWorkspace,
  ApplicationsWorkspaceSkeleton,
} from "~/modules/nextjob/applications-workspace";

export const generateMetadata = getMetadata({
  title: "common:applications",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.applications,
});

async function ApplicationsWorkspaceStream({
  userId,
}: {
  readonly userId: string;
}) {
  const { initialApplications, initialDocuments, pendingEmployerReplies } =
    await withRequestWorkspace(userId, () => ({
      initialApplications: listApplicationsForUser(userId),
      initialDocuments: getUserStore(userId).tailoredDocuments,
      pendingEmployerReplies: getUserStore(userId).pendingEmployerReplies,
    }));

  return (
    <ApplicationsWorkspace
      initialApplications={initialApplications}
      initialDocuments={initialDocuments}
      initialPendingReplies={pendingEmployerReplies}
    />
  );
}

export default async function ApplicationsPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  return (
    <Suspense fallback={<ApplicationsWorkspaceSkeleton />}>
      <ApplicationsWorkspaceStream userId={session.user.id} />
    </Suspense>
  );
}
