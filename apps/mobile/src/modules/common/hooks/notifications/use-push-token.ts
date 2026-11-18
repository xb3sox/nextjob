import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

import { NOTIFICATION_LOCALES } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { logger } from "@workspace/shared/logger";

import { useNotificationsPermissions } from "~/modules/common/hooks/notifications/use-notifications-permissions";
import { isAndroid } from "~/utils/device";

const registeredTokens = new Set<string>();

const fetchPushToken = async () => {
  if (isAndroid) {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.MAX,
    });
  }

  const pushToken = await Notifications.getExpoPushTokenAsync({
    projectId:
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId,
  });

  return pushToken.data;
};

export const usePushToken = () => {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const permissions = useNotificationsPermissions();

  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const getToken = useCallback(async () => {
    setIsLoading(true);

    try {
      const data = await fetchPushToken();
      setToken(data);
      return data;
    } catch (error) {
      logger.error("Failed to get Expo push token:", error);
      setToken(null);
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!permissions.isGranted) {
      return;
    }

    let cancelled = false;

    const syncToken = async () => {
      try {
        const data = await fetchPushToken();
        if (!cancelled) {
          setToken(data);
          // Register with the NextJob digest loop (fire-and-forget; one
          // attempt per token per app session).
          // Re-register when the zone or language changes, not only for a
          // new token, so the digest follows an in-app language switch.
          const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
          const locale = NOTIFICATION_LOCALES.find(
            (candidate) => candidate === language.slice(0, 2),
          );
          const fingerprint = `${data}|${timeZone}|${locale ?? ""}`;
          if (data && !registeredTokens.has(fingerprint)) {
            registeredTokens.add(fingerprint);
            void (async () => {
              try {
                const { api } = await import("~/lib/api");
                const res = await api.nextjob.notifications.register.$post({
                  json: {
                    expoToken: data,
                    platform: Platform.OS,
                    // Quiet hours and the digest language follow this device.
                    timeZone,
                    locale,
                  },
                });
                if (!res.ok) {
                  throw new Error(
                    `Push token registration failed: ${res.status}`,
                  );
                }
              } catch (error) {
                logger.warn("Push token registration failed:", error);
                registeredTokens.delete(fingerprint);
              }
            })();
          }
        }
      } catch (error) {
        logger.error("Failed to get Expo push token:", error);
        if (!cancelled) {
          setToken(null);
        }
      }
    };

    void syncToken();

    return () => {
      cancelled = true;
    };
  }, [permissions.isGranted, language]);

  return {
    token: permissions.isGranted ? token : null,
    isLoading: permissions.isGranted && isLoading,
    getToken,
  };
};
