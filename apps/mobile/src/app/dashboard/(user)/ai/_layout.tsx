import { router, Stack } from "expo-router";

import { useTranslation } from "@workspace/i18n";

import { BaseHeader } from "~/modules/common/layout/header";

export const unstable_settings = {
  anchor: "index",
};

/** The Career tab: My Career, with Interview prep and Networking above it. */
export default function CareerLayout() {
  const { t } = useTranslation("dashboard");
  return (
    <Stack
      screenOptions={{
        animation: "fade",
        animationDuration: 200,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen
        name="interview"
        options={{
          header: () => (
            <BaseHeader
              title={t("nextjob.interview.workspace.pageTitle")}
              onBack={router.back}
            />
          ),
        }}
      />
      <Stack.Screen
        name="network"
        options={{
          header: () => (
            <BaseHeader
              title={t("nextjob.network.workspace.pageTitle")}
              onBack={router.back}
            />
          ),
        }}
      />
    </Stack>
  );
}
