"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { automationSettingsSchema } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Input } from "@workspace/ui-web/input";
import { Switch } from "@workspace/ui-web/switch";

import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";

import type { z } from "zod";

const preferencesUrl = "/api/nextjob/career/preferences";
type Settings = z.infer<typeof automationSettingsSchema>;

export function AutomationCard({ userId }: { userId: string }) {
  const { t } = useTranslation(["dashboard", "common"]);
  const client = useQueryClient();
  const queryKey = ["nextjob", "automation", userId];
  const settings = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const response = await fetch(preferencesUrl, {
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("automation-load");
      return automationSettingsSchema.parse(await response.json());
    },
  });

  const pause = useMutation({
    mutationFn: async (paused: boolean) => {
      await client.cancelQueries({ queryKey });
      const response = await fetch("/api/nextjob/extension/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused }),
      });
      if (!response.ok) throw new Error("automation-pause");
      const result = automationSettingsSchema
        .pick({ automationPaused: true })
        .parse(await response.json());
      client.setQueryData<Settings>(
        queryKey,
        (previous) => previous && { ...previous, ...result },
      );
    },
  });

  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const response = await fetch(preferencesUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          automationMode: form.get("mode"),
          dailyApplicationCap: Number(form.get("cap")),
        }),
      });
      if (!response.ok) throw new Error("automation-save");
      await client.invalidateQueries({ queryKey });
      await client.invalidateQueries({ queryKey: ["nextjob", "career"] });
    },
  });

  return (
    <SettingsCard id="automation">
      <SettingsCardHeader>
        <SettingsCardTitle>{t("nextjob.automation.title")}</SettingsCardTitle>
      </SettingsCardHeader>
      <SettingsCardContent className="pb-6">
        {settings.data ? (
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="automation-pause">
                {t("nextjob.automation.pause")}
              </FieldLabel>
              <Switch
                id="automation-pause"
                aria-label={t("nextjob.automation.pause")}
                checked={
                  pause.isPending
                    ? pause.variables
                    : settings.data.automationPaused
                }
                disabled={pause.isPending || save.isPending}
                onCheckedChange={(checked) => pause.mutate(checked)}
              />
            </Field>
            {pause.isError && (
              <p role="alert">{t("nextjob.automation.pauseFailed")}</p>
            )}
            <form
              onChange={() => save.reset()}
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(new FormData(event.currentTarget));
              }}
            >
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="automation-mode">
                    {t("nextjob.automation.mode")}
                  </FieldLabel>
                  <select
                    id="automation-mode"
                    className="border-input bg-background rounded-md border px-3 py-2 text-sm"
                    name="mode"
                    disabled={save.isPending}
                    defaultValue={settings.data.automationMode}
                  >
                    <option value="review_first">
                      {t("nextjob.automation.manual")}
                    </option>
                    <option value="auto_apply">
                      {t("nextjob.automation.auto")}
                    </option>
                  </select>
                  <FieldDescription>
                    {t("nextjob.automation.modeHint")}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="automation-cap">
                    {t("nextjob.automation.cap")}
                  </FieldLabel>
                  <Input
                    id="automation-cap"
                    name="cap"
                    disabled={save.isPending}
                    type="number"
                    min={0}
                    max={2147483647}
                    step={1}
                    defaultValue={settings.data.dailyApplicationCap}
                    required
                  />
                  <FieldDescription>
                    {t("nextjob.automation.capHint")}
                  </FieldDescription>
                </Field>
                <Button
                  type="submit"
                  className="w-fit"
                  disabled={save.isPending || pause.isPending}
                >
                  {t("common:save")}
                </Button>
                {save.isSuccess && (
                  <p role="status">{t("nextjob.automation.saved")}</p>
                )}
                {save.isError && (
                  <p role="alert">{t("nextjob.automation.saveFailed")}</p>
                )}
              </FieldGroup>
            </form>
          </FieldGroup>
        ) : settings.isError ? (
          <p role="alert">{t("nextjob.automation.loadFailed")}</p>
        ) : (
          <p role="status">{t("common:loading")}</p>
        )}
      </SettingsCardContent>
    </SettingsCard>
  );
}
