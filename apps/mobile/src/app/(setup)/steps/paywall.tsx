import { router } from "expo-router";
import { View } from "react-native";

import { usePaywall } from "@workspace/billing-mobile";
import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Text } from "@workspace/ui-mobile/text";

import { useSetupSteps } from "~/app/(setup)/steps/_layout";
import { pathsConfig } from "~/config/paths";
import { ScrollView } from "~/modules/common/styled";

export default function PaywallStep() {
  const { t } = useTranslation(["common", "billing", "marketing"]);
  const { goNext } = useSetupSteps();
  const { present } = usePaywall();

  return (
    <>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        className="py-4"
      >
        <View className="items-start gap-1">
          <Text className="text-3xl font-bold tracking-tight">
            {t("setup.steps.step.paywall.title")}
          </Text>
          <Text className="text-muted-foreground leading-snug">
            {t("setup.steps.step.paywall.description")}
          </Text>
        </View>
      </ScrollView>

      <View className="mt-auto gap-2">
        <Button
          size="lg"
          testID="setup-step-skip"
          onPress={() => {
            goNext();
            router.replace(pathsConfig.dashboard.user.index);
          }}
          variant="ghost"
        >
          <Text>{t("skip")}</Text>
        </Button>
        <Button
          className="mt-auto"
          size="lg"
          onPress={() => void present({ trigger: "onboarding" })}
        >
          <Text>{t("setup.steps.step.paywall.cta")}</Text>
        </Button>
      </View>
    </>
  );
}
