"use client";

import { useConsent } from "@c15t/nextjs";
import { useEffect, useSyncExternalStore } from "react";

import { identify, Provider, reset } from "@workspace/analytics-web";

import { authClient } from "~/lib/auth/client";

const subscribeToNothing = () => () => undefined;

/**
 * False on the server and while hydrating. Consent kept in the browser is
 * unknown to the server, so reading it during hydration would render a
 * different tree (React error 418, #550).
 */
const useIsHydrated = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

export const AnalyticsProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const session = authClient.useSession();
  const hasConsent = useConsent("measurement");
  const enabled = useIsHydrated() && hasConsent;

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
