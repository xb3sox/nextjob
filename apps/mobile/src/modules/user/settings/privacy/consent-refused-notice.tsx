import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect } from "react";
import { Modal, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { DirectionRoot } from "@workspace/ui-mobile/direction";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import {
  isConsentFresh,
  useConsentRequiredStore,
} from "~/lib/api/consent-required";

import { consentRefusalView } from "./consent-choice";
import { CONSENT_QUERY_KEY, consentQueryOptions } from "./consent-step";

const PREFIX = "nextjob.consentRefused";

/**
 * Where a consent-required refusal leads (#349). With no stored choice the
 * one-time step asks (it reads the same query, refreshed here); when the
 * candidate declined processing, this explains and opens privacy settings.
 */
export function ConsentRefusedNotice() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const refusedAt = useConsentRequiredStore((state) => state.refusedAt);
  const clear = useConsentRequiredStore((state) => state.clear);
  const { data: consent, dataUpdatedAt } = useQuery(consentQueryOptions);
  // Decide only on a copy read after the refusal: an older one may predate
  // a change made elsewhere.
  const view = consentRefusalView(
    isConsentFresh(refusedAt, dataUpdatedAt),
    consent,
  );

  // A refusal means the stored choice may have changed elsewhere: read it
  // again so the step or this notice reflects the server. A read already
  // in flight began before the refusal, so it is cancelled, not reused.
  useEffect(() => {
    if (refusedAt === null) return;
    const reread = async () => {
      await queryClient.cancelQueries({ queryKey: CONSENT_QUERY_KEY });
      await queryClient.refetchQueries({ queryKey: CONSENT_QUERY_KEY });
    };
    void reread();
  }, [refusedAt, queryClient]);

  // Processing is allowed now, or the step is asking: nothing to explain.
  useEffect(() => {
    if (view === "resolved" || view === "step") clear();
  }, [view, clear]);

  const openSettings = () => {
    clear();
    router.navigate(pathsConfig.dashboard.user.settings.general.privacy);
  };

  return (
    <Modal
      visible={view === "notice"}
      transparent
      animationType="fade"
      onRequestClose={clear}
    >
      {/* A modal is a separate native root: apply the language's direction. */}
      <DirectionRoot>
        <View className="flex-1 items-center justify-center bg-black/40 px-6">
          <View
            role="alertdialog"
            aria-labelledby="consent-refused-title"
            className="bg-background w-full max-w-sm gap-3 rounded-lg p-5"
          >
            <Text
              nativeID="consent-refused-title"
              role="heading"
              aria-level={2}
              className="text-lg font-semibold"
            >
              {t(`${PREFIX}.title`)}
            </Text>
            <Text className="text-muted-foreground">
              {t(`${PREFIX}.description`)}
            </Text>
            <Button testID="consent-refused-settings" onPress={openSettings}>
              <Text>{t(`${PREFIX}.action`)}</Text>
            </Button>
            <Button variant="outline" onPress={clear}>
              <Text>{t(`${PREFIX}.dismiss`)}</Text>
            </Button>
          </View>
        </View>
      </DirectionRoot>
    </Modal>
  );
}
