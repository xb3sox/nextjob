import type { ConfigContext, ExpoConfig } from "expo/config";

const SPLASH = {
  imageWidth: 150,
  image: "./public/images/splash/splash.png",
  dark: {
    image: "./public/images/splash/splash.png",
    backgroundColor: "#0D121C",
  },
} as const;

const FONTS = [
  {
    fontFamily: "Geist",
    path: "./public/fonts/Geist-Variable.ttf",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    fontFamily: "Geist Mono",
    path: "./public/fonts/GeistMono-Variable.ttf",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  },
  {
    fontFamily: "Source Serif 4",
    path: "./public/fonts/SourceSerif4-Variable.ttf",
    weights: [200, 300, 400, 500, 600, 700, 800, 900],
  },
] as const;

const BILLING_KEYS = {
  ios: "EXPO_PUBLIC_REVENUECAT_APPLE_API_KEY",
  android: "EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY",
} as const;

/**
 * Without a RevenueCat key the app runs with billing off, which is right
 * for local and preview builds. A production build without one would ship
 * with no way to subscribe, so it fails here instead. EAS sets
 * EAS_BUILD_PLATFORM; without it (a local production export) both keys
 * are required.
 */
const assertProductionBillingKeys = () => {
  if (process.env.APP_ENV !== "production") {
    return;
  }

  const platform = process.env.EAS_BUILD_PLATFORM;
  // Literal keys: in CI type-aware lint sees this env value as `any`,
  // which cannot index BILLING_KEYS.
  const required =
    platform === "ios"
      ? [BILLING_KEYS.ios]
      : platform === "android"
        ? [BILLING_KEYS.android]
        : Object.values(BILLING_KEYS);
  const missing = required.filter((name) => !process.env[name]);

  if (missing.length > 0) {
    throw new Error(
      `Production builds need ${missing.join(" and ")}. Set ${missing.length > 1 ? "them" : "it"} as EAS environment variables.`,
    );
  }
};

export default ({ config }: ConfigContext): ExpoConfig => {
  assertProductionBillingKeys();

  return {
    ...config,
    name: "NextJob",
    slug: "nextjob",
    scheme: "nextjob",
    version: "1.8.0",
    orientation: "portrait",
    icon: "./public/images/icon/ios.png",
    userInterfaceStyle: "automatic",
    platforms: ["ios", "android"],
    updates: {
      url: "https://u.expo.dev/a7958179-7450-4e6f-8791-da222215909e",
    },
    ios: {
      bundleIdentifier: "com.nextjob.app",
      supportsTablet: true,
      usesAppleSignIn: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: "com.nextjob.app",
      // Firebase (push) config for com.nextjob.app: a path from the
      // environment (an EAS file secret, or a local file). Without one the
      // app builds and runs with Android push off.
      ...(process.env.GOOGLE_SERVICES_JSON
        ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
        : {}),
      adaptiveIcon: {
        monochromeImage: "./public/images/icon/android/monochrome.png",
        foregroundImage: "./public/images/icon/android/adaptive.png",
        backgroundColor: "#0D121C",
      },
    },
    extra: {
      eas: {
        projectId: "a7958179-7450-4e6f-8791-da222215909e",
      },
    },
    experiments: {
      tsconfigPaths: true,
      typedRoutes: true,
      autolinkingModuleResolution: true,
    },
    runtimeVersion: {
      policy: "appVersion",
    },
    plugins: [
      "expo-router",
      "expo-status-bar",
      [
        "expo-font",
        {
          android: {
            fonts: FONTS.map(({ fontFamily, path, weights }) => ({
              fontFamily,
              path,
              fontDefinitions: weights.map((weight) => ({ weight })),
            })),
          },
          ios: {
            fonts: FONTS.map(({ path }) => path),
          },
        },
      ],
      "expo-image",
      "expo-secure-store",
      "expo-image-picker",
      [
        "expo-notifications",
        {
          icon: "./public/images/icon/android/notification.png",
          defaultChannel: "default",
          color: "#0D121C",
        },
      ],
      "expo-web-browser",
      "expo-apple-authentication",
      "@react-native-google-signin/google-signin",
      /* required to enable i18n */
      "expo-localization",
      [
        "expo-build-properties",
        {
          android: {
            /* https://github.com/expo/expo/issues/15761 */
            extraProguardRules: "-keep public class com.horcrux.svg.** {*;}",
            allowBackup: false,
            usesCleartextTraffic:
              process.env.EXPO_PUBLIC_SITE_URL?.startsWith("http://") ?? false,
          },
          ios: {
            /* https://github.com/react-native-google-signin/google-signin/issues/1517 */
            extraPods: [{ name: "AppCheckCore", version: "11.2.0" }],
          },
        },
      ],
      ["expo-splash-screen", SPLASH],
    ],
  };
};
