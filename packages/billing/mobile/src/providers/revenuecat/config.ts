import { Platform } from "react-native";

import { env } from "./env";

/**
 * The RevenueCat key for this platform, or "" when none is set.
 *
 * Without a key the SDK is never configured, and every `Purchases` call
 * rejects with "There is no singleton instance". Callers check
 * `isRevenueCatEnabled` first, so the app runs with billing off.
 */
export const revenueCatApiKey =
  Platform.select({
    ios: env.EXPO_PUBLIC_REVENUECAT_APPLE_API_KEY,
    android: env.EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY,
  }) ?? "";

export const isRevenueCatEnabled = revenueCatApiKey.length > 0;
