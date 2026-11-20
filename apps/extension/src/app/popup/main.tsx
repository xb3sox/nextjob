import { useQuery } from "@tanstack/react-query";
import { Fragment, lazy, Suspense, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Separator } from "@workspace/ui-web/separator";

import { appConfig, getApiBaseUrl } from "~/config/app";
import { extensionFetch } from "~/lib/api/fetch";
import { Layout, render } from "~/modules/common/layout/layout";

import type { CandidateProfile } from "~/modules/connectors";

const PREFIX = "nextjob.extension.popup";

interface PopupProfile extends CandidateProfile {
  currentCompany?: string;
  currentTitle?: string;
}

type SyncState = "syncing" | "synced" | "signed-out" | "offline";

interface BundleSnapshot {
  state: Exclude<SyncState, "syncing">;
  profile: PopupProfile | null;
  automationPaused: boolean | null;
}

const fetchBundle = async (): Promise<BundleSnapshot> => {
  try {
    const response = await extensionFetch(
      "/api/nextjob/extension/autofill-bundle",
    );
    if (response.status === 401) {
      return { state: "signed-out", profile: null, automationPaused: null };
    }
    if (!response.ok) {
      return { state: "offline", profile: null, automationPaused: null };
    }
    const data = (await response.json()) as {
      profile?: PopupProfile;
      automationPaused?: boolean;
    };
    return {
      state: "synced",
      profile: data.profile ?? null,
      automationPaused:
        typeof data.automationPaused === "boolean"
          ? data.automationPaused
          : null,
    };
  } catch {
    return { state: "offline", profile: null, automationPaused: null };
  }
};

/** How each kind of form field is handled (server autofill policy). */
const POLICY_ROWS = [
  { field: "contact", action: "autoFill" },
  { field: "compensation", action: "approval" },
  { field: "protected", action: "userOnly" },
  { field: "verification", action: "blocked" },
] as const;

// Development only: a connector check on built-in sample forms. The
// dynamic import is dead code in production builds, so neither the
// module nor the sample forms ship.
// oxlint-disable-next-line turbo/no-undeclared-env-vars -- Vite's build-mode flag, not an environment variable
const DevAutofillCheck = import.meta.env.DEV
  ? lazy(() => import("./dev-autofill-check"))
  : null;

// Hooks (React Query, translations) need Layout's providers above them.
const PopupContent = () => {
  const { t } = useTranslation("dashboard");
  const bundle = useQuery({
    queryKey: ["nextjob", "extension", "bundle"],
    queryFn: fetchBundle,
    retry: false,
  });
  // The server's pause flag, until the candidate changes it here.
  const [pauseOverride, setPauseOverride] = useState<boolean | null>(null);
  const [isPausePending, setIsPausePending] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);

  const profile = bundle.data?.profile ?? null;
  const syncState: SyncState = bundle.isFetching
    ? "syncing"
    : (bundle.data?.state ?? "syncing");
  const isPaused = pauseOverride ?? bundle.data?.automationPaused ?? false;
  const sync = () => {
    setPauseOverride(null);
    void bundle.refetch();
  };

  const handleTogglePause = async () => {
    const nextPaused = !isPaused;
    setIsPausePending(true);
    setPauseError(null);
    try {
      const response = await extensionFetch("/api/nextjob/extension/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused }),
      });
      if (!response.ok) {
        setPauseError(
          t(nextPaused ? `${PREFIX}.pauseFailed` : `${PREFIX}.resumeFailed`),
        );
        return;
      }
      // Only reflect the new state once the server has confirmed it.
      setPauseOverride(nextPaused);
    } catch {
      setPauseError(t(`${PREFIX}.networkError`));
    } finally {
      setIsPausePending(false);
    }
  };

  const signedIn = syncState === "synced" && profile !== null;

  return (
    <>
      <main className="flex w-92 flex-col gap-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold">
                {t(`${PREFIX}.title`)}
              </CardTitle>
              {signedIn ? (
                <Badge variant={isPaused ? "destructive" : "default"}>
                  {t(isPaused ? `${PREFIX}.paused` : `${PREFIX}.active`)}
                </Badge>
              ) : null}
            </div>
            <CardDescription className="text-xs">
              {t(`${PREFIX}.subtitle`)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            {signedIn ? (
              <div className="rounded-md border p-2">
                <div dir="auto" className="font-medium">
                  {profile.fullName}
                </div>
                {profile.currentTitle || profile.currentCompany ? (
                  <div dir="auto" className="text-muted-foreground">
                    {[profile.currentTitle, profile.currentCompany]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                ) : null}
              </div>
            ) : null}

            <p role="status" className="text-muted-foreground">
              {t(`${PREFIX}.sync.${syncState}`)}
            </p>

            {syncState === "signed-out" ? (
              <Button
                size="sm"
                className="w-full text-xs"
                onClick={() =>
                  window.open(appConfig.url || getApiBaseUrl(), "_blank")
                }
              >
                <Icons.LogIn data-icon="inline-start" />
                {t(`${PREFIX}.signIn`)}
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 text-xs"
                  disabled={syncState === "syncing" || isPausePending}
                  onClick={sync}
                >
                  <Icons.Undo2 data-icon="inline-start" />
                  {t(`${PREFIX}.refresh`)}
                </Button>
                {signedIn ? (
                  <Button
                    size="sm"
                    variant={isPaused ? "default" : "destructive"}
                    className="flex-1 text-xs"
                    disabled={isPausePending}
                    onClick={() => void handleTogglePause()}
                  >
                    {isPaused ? (
                      <Icons.CheckCircle2 data-icon="inline-start" />
                    ) : (
                      <Icons.Lock data-icon="inline-start" />
                    )}
                    {t(isPaused ? `${PREFIX}.resume` : `${PREFIX}.pause`)}
                  </Button>
                ) : null}
              </div>
            )}

            {pauseError ? (
              <Alert variant="destructive">
                <Icons.Info />
                <AlertDescription className="text-[11px]">
                  {pauseError}
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold">
              {t(`${PREFIX}.policyHeading`)}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            <div className="flex flex-col gap-1.5">
              {POLICY_ROWS.map((rule, index) => (
                <Fragment key={rule.field}>
                  {index > 0 ? <Separator /> : null}
                  <div className="flex items-center justify-between gap-2 py-0.5">
                    <span>{t(`${PREFIX}.policy.fields.${rule.field}`)}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {t(`${PREFIX}.policy.actions.${rule.action}`)}
                    </Badge>
                  </div>
                </Fragment>
              ))}
            </div>
            {DevAutofillCheck ? (
              <Suspense fallback={null}>
                <DevAutofillCheck profile={profile} />
              </Suspense>
            ) : null}
          </CardContent>
        </Card>
      </main>
    </>
  );
};

const Popup = () => (
  <Layout className="gap-4 p-3">
    <PopupContent />
  </Layout>
);

render("root", <Popup />);
