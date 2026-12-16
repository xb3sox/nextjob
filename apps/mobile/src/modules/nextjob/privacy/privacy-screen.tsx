import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Share, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Icons } from "@workspace/ui-mobile/icons";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { SettingsTile } from "~/modules/common/settings-tile";
import { ScrollView } from "~/modules/common/styled";
import { ConsentCard } from "~/modules/user/settings/privacy/consent-card";

import { exportFileName, isErasureConfirmed } from "./privacy-actions";

const PREFIX = "nextjob.privacy.data";

/**
 * Privacy & data (#516): export (GDPR Art. 20), erase career data (Art. 17)
 * and the consent switches, on the same endpoints as the web card.
 */
export function PrivacyScreen() {
  const { t } = useTranslation(["dashboard", "common"]);
  const queryClient = useQueryClient();

  const refreshCareerData = () => {
    void queryClient.invalidateQueries({ queryKey: ["nextjob"] });
  };

  const exportData = useMutation({
    mutationFn: async () => {
      const res = await api.nextjob.privacy.export.$get();
      if (!res.ok) throw new Error("export failed");
      const bundle = await res.json();
      // The share sheet saves to Files or hands the JSON to another app.
      // Compact JSON: Android passes the text in an Intent (about 1 MB).
      await Share.share({
        title: exportFileName(new Date()),
        message: JSON.stringify(bundle),
      });
    },
    onError: () => {
      Alert.alert(t(`${PREFIX}.exportFailed`));
    },
  });

  const eraseData = useMutation({
    mutationFn: async () => {
      const res = await api.nextjob.privacy.delete.$post();
      if (!res.ok) throw new Error("erase failed");
      if (!isErasureConfirmed(await res.json())) {
        throw new Error("erase not confirmed");
      }
    },
    onSuccess: () => {
      // Refetch career data only once the alert is closed: erasure also
      // clears the stored consent, so the refetch opens the consent step,
      // and two native popups at once can drop one on iOS.
      Alert.alert(t(`${PREFIX}.erased`), undefined, [
        { text: t("common:close"), onPress: refreshCareerData },
      ]);
    },
    onError: () => {
      // The server may have dropped part of the data before failing.
      refreshCareerData();
      Alert.alert(t(`${PREFIX}.eraseFailed`));
    },
  });

  const confirmErase = () => {
    Alert.alert(
      t(`${PREFIX}.eraseConfirmTitle`),
      t(`${PREFIX}.eraseConfirmBody`),
      [
        { text: t("common:cancel"), style: "cancel" },
        {
          text: t(`${PREFIX}.eraseConfirmCta`),
          style: "destructive",
          onPress: () => eraseData.mutate(),
        },
      ],
    );
  };

  return (
    <ScrollView
      className="bg-background flex-1"
      contentContainerClassName="gap-2 py-2"
      showsVerticalScrollIndicator={false}
    >
      <SettingsTile
        icon={Icons.Download}
        testID="privacy-export"
        loading={exportData.isPending}
        disabled={exportData.isPending}
        onPress={() => exportData.mutate()}
      >
        <Text className="me-auto">
          {exportData.isPending
            ? t(`${PREFIX}.exporting`)
            : t(`${PREFIX}.exportLabel`)}
        </Text>
      </SettingsTile>
      <Text className="text-muted-foreground px-6 text-sm">
        {t(`${PREFIX}.exportDesc`)}
      </Text>

      <SettingsTile
        destructive
        icon={Icons.Trash2}
        testID="privacy-erase"
        loading={eraseData.isPending}
        disabled={eraseData.isPending}
        onPress={confirmErase}
      >
        <Text>{t(`${PREFIX}.eraseLabel`)}</Text>
      </SettingsTile>
      <Text className="text-muted-foreground px-6 text-sm">
        {t(`${PREFIX}.eraseDesc`)}
      </Text>

      {/* Same side inset as the settings tiles above. */}
      <View className="px-6 pt-4">
        <ConsentCard />
      </View>
    </ScrollView>
  );
}
