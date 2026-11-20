import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getUserStore, listApplicationsForUser } from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import {
  ApplicationsWorkspace,
  ApplicationsWorkspaceSkeleton,
} from "~/modules/nextjob/applications-workspace";

export const generateMetadata = getMetadata({
  title: "common:applications",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.applications,
});

export default async function ApplicationsPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const store = getUserStore(session.user.id);
  const initialApplications = listApplicationsForUser(session.user.id);

  return (
    <Suspense fallback={<ApplicationsWorkspaceSkeleton />}>
      <ApplicationsWorkspace
        initialApplications={initialApplications}
        initialDocuments={store.tailoredDocuments}
      />
    </Suspense>
  );
}
