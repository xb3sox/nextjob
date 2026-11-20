import { useEffect } from "react";
import Purchases, { LOG_LEVEL } from "react-native-purchases";

import { isRevenueCatEnabled, revenueCatApiKey } from "./config";

export const Provider = ({
  children,
  locale,
}: {
  children: React.ReactNode;
  locale?: string;
}) => {
  useEffect(() => {
    if (!isRevenueCatEnabled) {
      return;
    }

    if (__DEV__) {
      void Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    }

    Purchases.configure({
      apiKey: revenueCatApiKey,
      preferredUILocaleOverride: locale,
    });
  }, []);

  useEffect(() => {
    if (!isRevenueCatEnabled) {
      return;
    }

    void Purchases.overridePreferredLocale(locale ?? null);
  }, [locale]);

  return children;
};
