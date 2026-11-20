"use client";

import { useConsent } from "@c15t/nextjs";
import { useEffect } from "react";

import { identify, Provider, reset } from "@workspace/analytics-web";

import { authClient } from "~/lib/auth/client";

export const AnalyticsProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const session = authClient.useSession();
  const enabled = useConsent("measurement");

  useEffect(() => {
    if (session.isPending) {
      return;
    }

    if (!enabled) {
      return reset();
    }

    if (session.data?.user) {
      // The id only: analytics needs to tell visits apart, not who they
      // are, so no email or name goes to the analytics provider.
      identify(session.data.user.id, {});
    } else {
      reset();
    }
  }, [session, enabled]);

  return <Provider enabled={enabled}>{children}</Provider>;
};
