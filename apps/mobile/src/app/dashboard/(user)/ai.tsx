import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-mobile/tabs";
import { Text } from "@workspace/ui-mobile/text";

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
  const requestedTab = CAREER_TAB_VALUES.find((value) => value === tab);
  const [activeTab, setActiveTab] = useState<CareerTabValue>(
    requestedTab ?? "copilot",
  );

  // The Today queue opens a tab here (?tab=claims). The tab screen stays
  // mounted, so follow the parameter when it changes (adjusting state
  // during render, not in an effect).
  const [seenTab, setSeenTab] = useState(tab);
  if (tab !== seenTab) {
    setSeenTab(tab);
    if (requestedTab) setActiveTab(requestedTab);
  }

  return (
    <TabSafeAreaView className="flex-1" edges={{ bottom: true }}>
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as CareerTabValue)}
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
  );
}
