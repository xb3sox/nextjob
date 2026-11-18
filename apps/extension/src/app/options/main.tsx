import { useCallback, useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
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

const PREFIX = "nextjob.extension.options";

interface BundleStatusResponse {
  automationPaused?: boolean;
}

// Hooks (React Query, translations) need Layout's providers above them.
const OptionsContent = () => {
  const { t } = useTranslation("dashboard");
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
          t(checked ? `${PREFIX}.pauseFailed` : `${PREFIX}.resumeFailed`),
        );
        return;
      }
      // Only reflect the new state once the server has confirmed it.
      setIsPaused(checked);
    } catch {
      setIsPaused(previous);
      setPauseError(t(`${PREFIX}.networkError`));
    } finally {
      setIsPausePending(false);
    }
  };

  return (
    <>
      <div className="flex w-96 max-w-full flex-col gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              {t(`${PREFIX}.title`)}
            </CardTitle>
            <CardDescription className="text-xs">
              {t(`${PREFIX}.description`)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            <div
              className="flex items-center justify-between"
              role="status"
              aria-live="polite"
            >
              <span className="text-muted-foreground">
                {t(`${PREFIX}.connection`)}
              </span>
              <Badge
                variant={connection === "connected" ? "default" : "destructive"}
              >
                {t(`${PREFIX}.status.${connection}`)}
              </Badge>
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <label
                htmlFor="options-pause-toggle"
                className="cursor-pointer font-medium"
              >
                {t(`${PREFIX}.pause`)}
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
              {t(`${PREFIX}.refresh`)}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold">
              {t(`${PREFIX}.platforms`)}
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
              aria-label={t(`${PREFIX}.openWebApp`)}
            />
          }
        >
          <span>{t(`${PREFIX}.openWebApp`)}</span>
          <Icons.ArrowUpRight data-icon="inline-end" />
        </Button>
      </div>
    </>
  );
};

const Options = () => (
  <Layout className="p-6">
    <OptionsContent />
  </Layout>
);

render("root", <Options />);
