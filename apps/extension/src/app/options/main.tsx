import { useCallback, useEffect, useState } from "react";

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
import { Switch } from "@workspace/ui-web/switch";

import { appConfig } from "~/config/app";
import { Message, sendMessage } from "~/lib/messaging";
import { Layout, render } from "~/modules/common/layout/layout";

const SUPPORTED_PLATFORMS = [
  "Greenhouse",
  "Lever",
  "Workday",
  "Ashby",
  "LinkedIn",
  "Indeed",
] as const;

type ConnectionStatus = "connected" | "signed-out" | "offline";

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  connected: "Connected",
  "signed-out": "Signed out",
  offline: "Offline",
};

interface BundleStatusResponse {
  automationPaused?: boolean;
}

const Options = () => {
  const [connection, setConnection] = useState<ConnectionStatus>("offline");
  const [isPaused, setIsPaused] = useState(false);
  const [isPausePending, setIsPausePending] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchConnectionState = useCallback(async (): Promise<{
    connection: ConnectionStatus;
    automationPaused?: boolean;
  }> => {
    try {
      const response = await sendMessage(Message.API_FETCH, {
        path: "/api/nextjob/extension/autofill-bundle",
      });
      if (!response.ok) {
        return {
          connection: response.status === 401 ? "signed-out" : "offline",
        };
      }
      const data = response.data as BundleStatusResponse | null;
      return {
        connection: "connected",
        automationPaused: data?.automationPaused,
      };
    } catch {
      return { connection: "offline" };
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchConnectionState().then((state) => {
      if (cancelled) return null;
      setConnection(state.connection);
      if (typeof state.automationPaused === "boolean") {
        setIsPaused(state.automationPaused);
      }
      return null;
    });
    return () => {
      cancelled = true;
    };
  }, [fetchConnectionState]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    void fetchConnectionState().then((state) => {
      setConnection(state.connection);
      if (typeof state.automationPaused === "boolean") {
        setIsPaused(state.automationPaused);
      }
      setIsRefreshing(false);
      return null;
    });
  };

  const handleTogglePause = async (checked: boolean) => {
    const previous = isPaused;
    setIsPausePending(true);
    setPauseError(null);
    try {
      const response = await sendMessage(Message.API_FETCH, {
        path: "/api/nextjob/extension/pause",
        method: "POST",
        body: { paused: checked },
      });
      if (!response.ok) {
        setIsPaused(previous);
        setPauseError(
          `Failed to ${checked ? "pause" : "resume"} autofill (status ${response.status}).`,
        );
        return;
      }
      // Only reflect the new state once the server has confirmed it.
      setIsPaused(checked);
    } catch {
      setIsPaused(previous);
      setPauseError("Network error while updating autofill pause state.");
    } finally {
      setIsPausePending(false);
    }
  };

  return (
    <Layout className="p-6">
      <div className="flex w-96 max-w-full flex-col gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              NextJob Autofill Settings
            </CardTitle>
            <CardDescription className="text-xs">
              Connection and pause state sync with the NextJob web app.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            <div
              className="flex items-center justify-between"
              role="status"
              aria-live="polite"
            >
              <span className="text-muted-foreground">Connection</span>
              <Badge
                variant={connection === "connected" ? "default" : "destructive"}
              >
                {CONNECTION_LABELS[connection]}
              </Badge>
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <label
                htmlFor="options-pause-toggle"
                className="cursor-pointer font-medium"
              >
                Pause extension autofill
              </label>
              <Switch
                id="options-pause-toggle"
                checked={isPaused}
                disabled={isPausePending || connection !== "connected"}
                onCheckedChange={(checked) => {
                  void handleTogglePause(checked);
                }}
              />
            </div>
            {pauseError ? (
              <p className="text-destructive" role="status" aria-live="polite">
                {pauseError}
              </p>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              disabled={isRefreshing}
              onClick={handleRefresh}
            >
              <Icons.Undo2 data-icon="inline-start" />
              Refresh status
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold">
              Supported ATS platforms
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {SUPPORTED_PLATFORMS.map((platform) => (
              <Badge key={platform} variant="outline">
                {platform}
              </Badge>
            ))}
          </CardContent>
        </Card>

        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={
            <a
              href={appConfig.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Sign in to NextJob"
            />
          }
        >
          <span>Sign in to NextJob</span>
          <Icons.ArrowUpRight data-icon="inline-end" />
        </Button>
      </div>
    </Layout>
  );
};

render("root", <Options />);
