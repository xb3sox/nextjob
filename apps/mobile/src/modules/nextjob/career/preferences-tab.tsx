import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";

import { careerPreferencesSchema } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-mobile/button";
import { Card, CardContent } from "@workspace/ui-mobile/card";
import { Input } from "@workspace/ui-mobile/input";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Switch } from "@workspace/ui-mobile/switch";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui-mobile/tabs";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { ScrollView } from "~/modules/common/styled";

import { ContactDetailsCard } from "./contact-details-card";

import type { z } from "zod";

type Preferences = z.infer<typeof careerPreferencesSchema>;

interface PreferencesFormState {
  targetRoles: string;
  locations: string;
  minSalary: string;
  requiresSponsorship: boolean;
  automationMode: Preferences["automationMode"];
  dailyApplicationCap: number;
}

const toFormState = (preferences: Preferences): PreferencesFormState => ({
  targetRoles: preferences.targetRoles.join(", "),
  locations: preferences.locations.join(", "),
  minSalary:
    preferences.minSalary === null ? "" : String(preferences.minSalary),
  requiresSponsorship: preferences.requiresSponsorship,
  automationMode: preferences.automationMode,
  dailyApplicationCap: preferences.dailyApplicationCap,
});

// The API validates the FULL careerPreferencesSchema on PUT, so send the
// loaded preferences merged with the fields this tab edits.
const buildPayload = (
  preferences: Preferences,
  form: PreferencesFormState,
): Preferences => {
  const parsedMinSalary = Number(form.minSalary.trim());
  return {
    ...preferences,
    targetRoles: form.targetRoles
      .split(",")
      .map((role) => role.trim())
      .filter((role) => role.length > 0),
    locations: form.locations
      .split(",")
      .map((location) => location.trim())
      .filter((location) => location.length > 0),
    minSalary:
      form.minSalary.trim().length > 0 && Number.isFinite(parsedMinSalary)
        ? parsedMinSalary
        : null,
    requiresSponsorship: form.requiresSponsorship,
    automationMode: form.automationMode,
    dailyApplicationCap: form.dailyApplicationCap,
  };
};

export function PreferencesTab() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PreferencesFormState | null>(null);
  const [invalidSalary, setInvalidSalary] = useState(false);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["nextjob", "career", "preferences"],
    queryFn: async (): Promise<Preferences> => {
      const res = await api.nextjob.career.$get();
      if (!res.ok) {
        throw new Error(t("nextjob.career.preferences.saveFailedError"));
      }
      const json = await res.json();
      const parsed = careerPreferencesSchema.safeParse(json.preferences);
      if (!parsed.success) {
        throw new Error(t("nextjob.career.preferences.saveFailedError"));
      }
      return parsed.data;
    },
  });

  const loadedPreferences = data ?? null;
  const form =
    draft ?? (loadedPreferences ? toFormState(loadedPreferences) : null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!loadedPreferences || !form) {
        throw new Error(t("nextjob.career.preferences.saveFailedError"));
      }
      if (
        form.minSalary.trim().length > 0 &&
        !Number.isFinite(Number(form.minSalary.trim()))
      ) {
        throw new Error(t("nextjob.career.preferences.invalidSalaryError"));
      }
      const res = await api.nextjob.career.preferences.$put({
        json: buildPayload(loadedPreferences, form),
      });
      if (!res.ok) {
        throw new Error(t("nextjob.career.preferences.saveFailedError"));
      }
      return res.json();
    },
    onSuccess: () => {
      setDraft(null);
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "career"],
      });
    },
    onError: (error: Error) => {
      setInvalidSalary(
        error.message === t("nextjob.career.preferences.invalidSalaryError"),
      );
    },
  });

  if (isPending) {
    return (
      <View className="items-center py-10">
        <Spinner className="size-6" />
      </View>
    );
  }

  if (isError || !form || !loadedPreferences) {
    return (
      <View className="items-center gap-3 py-10">
        <Text className="text-muted-foreground text-sm">
          {t("nextjob.career.preferences.saveFailedError")}
        </Text>
        <Button size="sm" variant="outline" onPress={() => void refetch()}>
          <Text>{t("nextjob.career.preferences.retry")}</Text>
        </Button>
      </View>
    );
  }

  const update = (patch: Partial<PreferencesFormState>) =>
    setDraft((previous) => {
      const base =
        previous ?? (loadedPreferences ? toFormState(loadedPreferences) : null);
      return base ? { ...base, ...patch } : null;
    });

  return (
    <ScrollView contentContainerClassName="gap-4 pb-6">
      <Card>
        <CardContent className="gap-5">
          <View className="gap-2">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.targetRolesInputLabel")}
            </Text>
            <Input
              onChangeText={(value) => update({ targetRoles: value })}
              placeholder={t(
                "nextjob.career.preferences.targetRolesPlaceholder",
              )}
              value={form.targetRoles}
            />
          </View>

          <View className="gap-2">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.locationsInputLabel")}
            </Text>
            <Input
              onChangeText={(value) => update({ locations: value })}
              placeholder={t("nextjob.career.preferences.locationsPlaceholder")}
              value={form.locations}
            />
          </View>

          <View className="gap-2">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.minSalaryInputLabel", {
                currency: loadedPreferences.currency,
              })}
            </Text>
            <Input
              inputMode="numeric"
              onChangeText={(value) => {
                update({ minSalary: value });
                setInvalidSalary(false);
              }}
              placeholder={t("nextjob.career.preferences.minSalary")}
              value={form.minSalary}
            />
            {invalidSalary && (
              <Text className="text-destructive text-xs">
                {t("nextjob.career.preferences.invalidSalaryError")}
              </Text>
            )}
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.requireSponsorshipLabel")}
            </Text>
            <Switch
              checked={form.requiresSponsorship}
              onCheckedChange={(checked) =>
                update({ requiresSponsorship: checked })
              }
            />
          </View>
          <Text className="text-muted-foreground text-xs">
            {t("nextjob.career.preferences.requireSponsorshipDesc")}
          </Text>

          <View className="gap-2">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.cardTitle")}
            </Text>
            <Tabs
              value={form.automationMode}
              onValueChange={(value) =>
                update({
                  automationMode:
                    value === "auto_apply" ? "auto_apply" : "review_first",
                })
              }
            >
              <TabsList>
                <TabsTrigger value="review_first">
                  <Text className="text-xs">
                    {t("nextjob.career.preferences.required")}
                  </Text>
                </TabsTrigger>
                <TabsTrigger value="auto_apply">
                  <Text className="text-xs">
                    {t("nextjob.career.preferences.flexible")}
                  </Text>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </View>

          <View className="gap-2">
            <Text className="text-sm font-medium">
              {t("nextjob.career.preferences.dailyCapLabel", {
                count: form.dailyApplicationCap,
              })}
            </Text>
            <View className="flex-row items-center gap-3">
              <Button
                accessibilityLabel={t(
                  "nextjob.career.preferences.capDecreaseAria",
                )}
                size="sm"
                variant="outline"
                onPress={() =>
                  update({
                    dailyApplicationCap: Math.max(
                      0,
                      form.dailyApplicationCap - 1,
                    ),
                  })
                }
              >
                <Text>−</Text>
              </Button>
              <Text className={cn("w-10 text-center font-mono tabular-nums")}>
                {form.dailyApplicationCap}
              </Text>
              <Button
                accessibilityLabel={t(
                  "nextjob.career.preferences.capIncreaseAria",
                )}
                size="sm"
                variant="outline"
                onPress={() =>
                  update({
                    dailyApplicationCap: Math.min(
                      50,
                      form.dailyApplicationCap + 1,
                    ),
                  })
                }
              >
                <Text>+</Text>
              </Button>
            </View>
          </View>

          {saveMutation.isError && !invalidSalary && (
            <Text className="text-destructive text-xs">
              {t("nextjob.career.preferences.saveFailedError")}
            </Text>
          )}

          <Button
            disabled={saveMutation.isPending}
            onPress={() => saveMutation.mutate()}
          >
            {saveMutation.isPending && <Spinner className="size-4" />}
            <Text>
              {saveMutation.isPending
                ? t("nextjob.career.preferences.saving")
                : t("nextjob.career.preferences.savePreferences")}
            </Text>
          </Button>
        </CardContent>
      </Card>

      <ContactDetailsCard />
    </ScrollView>
  );
}
