import { redirect } from "next/navigation";
import { Suspense } from "react";

import { listContacts, listReferrals } from "@workspace/api/nextjob";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { withRequestWorkspace } from "~/lib/nextjob/workspace";
import {
  NetworkWorkspace,
  NetworkWorkspaceSkeleton,
} from "~/modules/nextjob/network-workspace";

export const generateMetadata = getMetadata({
  title: "common:networking",
  description: "marketing:product.description",
  path: pathsConfig.dashboard.user.network,
});

async function NetworkWorkspaceStream({ userId }: { readonly userId: string }) {
  const [locale, { initialContacts, initialReferrals }] = await Promise.all([
    getLocale(),
    withRequestWorkspace(userId, () => ({
      initialContacts: listContacts(userId),
      initialReferrals: listReferrals(userId),
    })),
  ]);

  return (
    <NetworkWorkspace
      initialContacts={initialContacts}
      initialReferrals={initialReferrals}
      locale={locale}
    />
  );
}

export default async function NetworkPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  return (
    <Suspense fallback={<NetworkWorkspaceSkeleton />}>
      <NetworkWorkspaceStream userId={session.user.id} />
    </Suspense>
  );
}
