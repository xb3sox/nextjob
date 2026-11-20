import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-mobile/tabs";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import { UserHeader } from "~/modules/common/layout/header";
import { TabSafeAreaView } from "~/modules/common/styled";
import { ClaimsTab } from "~/modules/nextjob/career/claims-tab";
import { CopilotTab } from "~/modules/nextjob/career/copilot-tab";
import { ImportTab } from "~/modules/nextjob/career/import-tab";
import { PreferencesTab } from "~/modules/nextjob/career/preferences-tab";

const CAREER_TAB_VALUES = [
  "copilot",
  "claims",
  "import",
  "preferences",
] as const;

type CareerTabValue = (typeof CAREER_TAB_VALUES)[number];

const TAB_TITLE_KEYS: Record<
  CareerTabValue,
  `nextjob.career.tabs.${CareerTabValue}`
> = {
  copilot: "nextjob.career.tabs.copilot",
  claims: "nextjob.career.tabs.claims",
  import: "nextjob.career.tabs.import",
  preferences: "nextjob.career.tabs.preferences",
};

export default function AI() {
  const { t } = useTranslation("dashboard");
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  // The route parameter is the selected tab, so links (the Today queue
  // opens ?tab=claims) and taps on the tabs always agree, even when the
  // same link is followed again after switching tabs.
  const activeTab: CareerTabValue =
    CAREER_TAB_VALUES.find((value) => value === tab) ?? "copilot";

  return (
    // Same frame as the other tabs: the header keeps content clear of the
    // status bar.
    <View className="bg-background flex-1">
      <UserHeader />
      <TabSafeAreaView className="flex-1" edges={{ bottom: true }}>
        {/* Interview prep and Networking, as on the web's sidebar. */}
        <View className="flex-row gap-2 px-4 pt-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            testID="career-open-interview"
            onPress={() =>
              router.navigate(pathsConfig.dashboard.user.interview)
            }
          >
            <Text>{t("nextjob.interview.workspace.pageTitle")}</Text>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            testID="career-open-network"
            onPress={() => router.navigate(pathsConfig.dashboard.user.network)}
          >
            <Text>{t("nextjob.network.workspace.pageTitle")}</Text>
          </Button>
        </View>
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            const next = CAREER_TAB_VALUES.find((item) => item === value);
            if (next) router.setParams({ tab: next });
          }}
          className="flex-1 px-4 pt-2 pb-4"
        >
          <TabsList className="w-full flex-row">
            {CAREER_TAB_VALUES.map((value) => (
              <TabsTrigger key={value} className="flex-1" value={value}>
                <Text className="text-xs">{t(TAB_TITLE_KEYS[value])}</Text>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent className="flex-1" value="copilot">
            <CopilotTab />
          </TabsContent>
          <TabsContent className="flex-1" value="claims">
            <ClaimsTab />
          </TabsContent>
          <TabsContent className="flex-1" value="import">
            <ImportTab />
          </TabsContent>
          <TabsContent className="flex-1" value="preferences">
            <PreferencesTab />
          </TabsContent>
        </Tabs>
      </TabSafeAreaView>
    </View>
  );
}
