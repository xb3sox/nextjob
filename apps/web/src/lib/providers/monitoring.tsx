"use client";

import { useEffect } from "react";

import { identify } from "@workspace/monitoring-web";

import { authClient } from "~/lib/auth/client";

export const MonitoringProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const session = authClient.useSession();

  useEffect(() => {
    if (session.isPending) {
      return;
    }

    // The id only: error reports must not carry the email, name or
    // avatar of the signed-in user.
    const user = session.data?.user;
    identify(user ? { id: user.id } : null);
  }, [session]);

  return <>{children}</>;
};
