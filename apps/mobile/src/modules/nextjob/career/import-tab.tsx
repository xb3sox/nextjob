import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui-mobile/alert";
import { Button } from "@workspace/ui-mobile/button";
import { Icons } from "@workspace/ui-mobile/icons";
import { Text } from "@workspace/ui-mobile/text";
import { Textarea } from "@workspace/ui-mobile/textarea";

import { api } from "~/lib/api";
import { ScrollView } from "~/modules/common/styled";

type ImportFormat = "text" | "json_resume";

const IMPORT_FORMATS: readonly { value: ImportFormat; labelKey: string }[] = [
  {
    value: "text",
    labelKey: "nextjob.career.import.formatLabels.text",
  },
  {
    value: "json_resume",
    labelKey: "nextjob.career.import.formatLabels.json_resume",
  },
];

interface ImportResult {
  evidence: { extractedFactCount: number };
  importedClaims: unknown[];
  conflictCount: number;
}

export function ImportTab() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();

  const [format, setFormat] = useState<ImportFormat>("text");
  const [content, setContent] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const importMutation = useMutation({
    mutationFn: async (payload: {
      format: ImportFormat;
      content: string;
    }): Promise<ImportResult> => {
      const res = await api.nextjob.career.import.$post({ json: payload });
      if (!res.ok) {
        throw new Error(t("nextjob.career.import.importFailedError"));
      }
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      setContent("");
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "career", "workspace"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "today"],
      });
    },
  });

  const handleImport = () => {
    setValidationError(null);
    setResult(null);

    const trimmed = content.trim();
    if (!trimmed) {
      setValidationError(t("nextjob.career.import.emptyContentError"));
      return;
    }
    if (trimmed.length < 3) {
      setValidationError(t("nextjob.career.import.minCharsError"));
      return;
    }

    importMutation.mutate({ format, content: trimmed });
  };

  return (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-4 px-6 pb-10 pt-2"
      keyboardShouldPersistTaps="handled"
      bounces={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold">
          {t("nextjob.mobile.import.title")}
        </Text>
        <Text className="text-muted-foreground">
          {t("nextjob.mobile.import.description")}
        </Text>
      </View>

      <View className="gap-1.5">
        <Text className="font-medium">
          {t("nextjob.mobile.import.formatLabel")}
        </Text>
        <View
          className="bg-muted flex-row rounded-lg p-[3px]"
          role="radiogroup"
          accessibilityLabel={t("nextjob.mobile.import.formatLabel")}
        >
          {IMPORT_FORMATS.map((item) => (
            <View key={item.value} className="flex-1">
              <Button
                variant={format === item.value ? "secondary" : "ghost"}
                size="sm"
                className="w-full"
                // `role` overrides the Button's own role="button".
                role="radio"
                aria-checked={format === item.value}
                onPress={() => setFormat(item.value)}
              >
                <Text className="text-xs">
                  {t(
                    item.labelKey as "nextjob.career.import.formatLabels.text",
                  )}
                </Text>
              </Button>
            </View>
          ))}
        </View>
      </View>

      <View className="gap-1.5">
        <Text className="font-medium">
          {t("nextjob.career.import.contentLabel")}
        </Text>
        <Textarea
          accessibilityLabel={t("nextjob.career.import.contentLabel")}
          placeholder={t("nextjob.career.import.contentPlaceholder")}
          value={content}
          onChange={(e) => setContent(e.nativeEvent.text)}
          className="min-h-44"
          multiline
          textAlignVertical="top"
        />
      </View>

      {validationError ? (
        <Alert variant="destructive" icon={Icons.CircleX}>
          <AlertTitle>{validationError}</AlertTitle>
        </Alert>
      ) : null}

      {importMutation.isError ? (
        <Alert variant="destructive" icon={Icons.CircleX}>
          <AlertTitle>
            {importMutation.error instanceof Error
              ? importMutation.error.message
              : t("nextjob.career.import.importFailedError")}
          </AlertTitle>
        </Alert>
      ) : null}

      {result ? (
        <Alert variant="success" icon={Icons.BadgeCheck}>
          <AlertTitle>
            {t("nextjob.career.import.importedSummary", {
              items: t("nextjob.career.import.importedItems", {
                count: result.importedClaims.length,
              }),
              conflicts: t("nextjob.career.import.importedConflicts", {
                count: result.conflictCount,
              }),
            })}
          </AlertTitle>
          <AlertDescription>
            {t("nextjob.career.import.importedHint")}
          </AlertDescription>
        </Alert>
      ) : null}

      <Button
        size="lg"
        disabled={importMutation.isPending || !content.trim()}
        accessibilityState={{ busy: importMutation.isPending }}
        onPress={handleImport}
      >
        <Icons.Download className="text-primary-foreground" size={16} />
        <Text>
          {importMutation.isPending
            ? t("nextjob.career.import.importing")
            : t("nextjob.career.import.importSubmit")}
        </Text>
      </Button>
    </ScrollView>
  );
}
