import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Checkbox } from "@workspace/ui-mobile/checkbox";
import { DirectionRoot } from "@workspace/ui-mobile/direction";
import { Field, FieldLabel } from "@workspace/ui-mobile/field";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { SafeAreaView, ScrollView } from "~/modules/common/styled";

import { consentChoice, needsConsentChoice } from "./consent-choice";

export const CONSENT_QUERY_KEY = ["nextjob", "privacy", "consent"];
const PREFIX = "nextjob.consentStep";

/** The stored privacy choice; shared by the step, the notice and Settings. */
export const consentQueryOptions = {
  queryKey: CONSENT_QUERY_KEY,
  queryFn: async (): Promise<unknown> => {
    const res = await api.nextjob.privacy.consent.$get();
    if (!res.ok) throw new Error("load failed");
    return res.json();
  },
};

/**
 * The one-time privacy choice, as on the web (#349). A user with no stored
 * choice consents to nothing, so processing features would fail until they
 * found the switches in Settings; this asks once, with both boxes unticked.
 * The choice is saved, declining included, and is not asked again.
 */
export function ConsentStep() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [dataProcessing, setDataProcessing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState(false);

  // Same query as the Settings consent card, so both stay in step.
  const { data: consent } = useQuery(consentQueryOptions);

  const save = useMutation({
    mutationFn: async () => {
      const res = await api.nextjob.privacy.consent.$post({
        json: consentChoice(dataProcessing, aiAnalysis),
      });
      if (!res.ok) throw new Error("save failed");
      // Done only when the server reads the choice back as stored; until
      // then the step stays open and says the save failed.
      await queryClient.invalidateQueries({ queryKey: CONSENT_QUERY_KEY });
      if (needsConsentChoice(queryClient.getQueryData(CONSENT_QUERY_KEY))) {
        throw new Error("choice not confirmed");
      }
    },
  });

  // Open exactly while the server has no stored choice.
  const isOpen = needsConsentChoice(consent);
  // While a choice is being saved, nothing can change it: the screen must
  // show exactly what is being stored.
  const isLocked = save.isPending;

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      // A choice is required: there is no dismiss without saving.
      onRequestClose={() => undefined}
    >
      {/* A modal is a separate native root: apply the language's direction. */}
      <DirectionRoot>
        <SafeAreaView className="bg-background flex-1 px-6">
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            className="py-6"
          >
            <View className="gap-6">
              <View className="gap-2">
                <Text
                  role="heading"
                  aria-level={1}
                  className="text-2xl font-bold tracking-tight"
                >
                  {t(`${PREFIX}.title`)}
                </Text>
                <Text className="text-muted-foreground leading-snug">
                  {t(`${PREFIX}.description`)}
                </Text>
              </View>

              <Field orientation="horizontal">
                <Checkbox
                  testID="consent-step-data-processing"
                  aria-label={t(`${PREFIX}.dataProcessingLabel`)}
                  checked={dataProcessing}
                  onCheckedChange={setDataProcessing}
                  disabled={isLocked}
                />
                <View className="flex-1 gap-1">
                  <FieldLabel
                    onPress={() => {
                      if (!isLocked) setDataProcessing((value) => !value);
                    }}
                  >
                    {t(`${PREFIX}.dataProcessingLabel`)}
                  </FieldLabel>
                  <Text className="text-muted-foreground text-xs">
                    {t(`${PREFIX}.dataProcessingHint`)}
                  </Text>
                </View>
              </Field>

              <Field orientation="horizontal">
                <Checkbox
                  testID="consent-step-ai-analysis"
                  aria-label={t(`${PREFIX}.aiAnalysisLabel`)}
                  checked={dataProcessing && aiAnalysis}
                  onCheckedChange={setAiAnalysis}
                  disabled={isLocked || !dataProcessing}
                />
                <View className="flex-1 gap-1">
                  <FieldLabel
                    onPress={() => {
                      if (!isLocked && dataProcessing) {
                        setAiAnalysis((value) => !value);
                      }
                    }}
                  >
                    {t(`${PREFIX}.aiAnalysisLabel`)}
                  </FieldLabel>
                  <Text className="text-muted-foreground text-xs">
                    {t(`${PREFIX}.aiAnalysisHint`)}
                  </Text>
                </View>
              </Field>

              <Text className="text-muted-foreground text-sm">
                {t(`${PREFIX}.changeLater`)}
              </Text>

              {save.isError ? (
                <Text role="alert" className="text-destructive text-sm">
                  {t(`${PREFIX}.saveFailed`)}
                </Text>
              ) : null}
            </View>
          </ScrollView>

          <Button
            size="lg"
            className="mb-4"
            testID="consent-step-save"
            disabled={save.isPending}
            onPress={() => save.mutate()}
          >
            <Text>{t(`${PREFIX}.save`)}</Text>
          </Button>
        </SafeAreaView>
      </DirectionRoot>
    </Modal>
  );
}
