import { NativeTabs } from "expo-router/native-tabs";

import { useTranslation } from "@workspace/i18n";

import { useTabsTheme } from "~/modules/common/hooks/use-tabs-theme";
import { ConsentRefusedNotice } from "~/modules/user/settings/privacy/consent-refused-notice";
import { ConsentStep } from "~/modules/user/settings/privacy/consent-step";

export const unstable_settings = {
  anchor: "index",
};

export default function UserLayout() {
  const { t } = useTranslation("common");
  const theme = useTabsTheme();

  return (
    <>
      {/* Asked once, over every tab, until a privacy choice is stored. */}
      <ConsentStep />
      <ConsentRefusedNotice />
      {/* Android hides inactive labels with five tabs; keep every label visible. */}
      <NativeTabs {...theme} labelVisibilityMode="labeled">
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon
            sf={{ default: "house", selected: "house.fill" }}
            drawable="ic_menu_home"
          />
          <NativeTabs.Trigger.Label>{t("home")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger
          name="jobs"
          activityEnabled
          disableAutomaticContentInsets
        >
          <NativeTabs.Trigger.Icon
            sf={{ default: "briefcase", selected: "briefcase.fill" }}
            drawable="ic_menu_search"
          />
          <NativeTabs.Trigger.Label>{t("jobs")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="applications">
          <NativeTabs.Trigger.Icon
            sf={{ default: "doc.text", selected: "doc.text.fill" }}
            drawable="ic_menu_agenda"
          />
          <NativeTabs.Trigger.Label>
            {t("applications")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="ai">
          <NativeTabs.Trigger.Icon
            sf={{ default: "sparkles", selected: "sparkles" }}
            drawable="ic_menu_compass"
          />
          <NativeTabs.Trigger.Label>{t("ai")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="settings">
          <NativeTabs.Trigger.Icon
            sf={{ default: "gearshape", selected: "gearshape.fill" }}
            drawable="ic_settings"
          />
          <NativeTabs.Trigger.Label>{t("settings")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}
