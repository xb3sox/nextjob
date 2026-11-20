import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCareerWorkspace } from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  MyCareerWorkspace,
  MyCareerWorkspaceSkeleton,
} from "~/modules/nextjob/my-career-workspace";

export const generateMetadata = getMetadata({
  title: "common:myCareer",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.career,
});

export default async function MyCareerPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const userId = session.user.id;
  const initialData = await withRequestWorkspace(userId, () =>
    getCareerWorkspace(userId),
  );

  return (
    <Suspense fallback={<MyCareerWorkspaceSkeleton />}>
      <MyCareerWorkspace initialData={initialData} />
    </Suspense>
  );
}
