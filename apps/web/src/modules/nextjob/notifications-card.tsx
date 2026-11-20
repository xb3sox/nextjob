"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { NOTIFICATION_LOCALES } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Spinner } from "@workspace/ui-web/spinner";
import { Switch } from "@workspace/ui-web/switch";
import { toast } from "@workspace/ui-web/toast";

import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardFooter,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";

interface NotificationPrefs {
  digestEnabled: boolean;
  pushEnabled: boolean;
  emailEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

const TIME_OPTIONS = Array.from({ length: 24 * 4 }, (_, index) => {
  const minutes = index * 15;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
});

const subscribeToNothing = () => () => undefined;
const readDeviceTimeZone = (): string =>
  new Intl.DateTimeFormat().resolvedOptions().timeZone;

export const NotificationsCard = () => {
  const { t, i18n } = useTranslation("dashboard");
  // Quiet hours are kept in this device's zone (unknown while rendering on
  // the server); the digest also uses the language the app is read in.
  const timeZone = useSyncExternalStore(
    subscribeToNothing,
    readDeviceTimeZone,
    () => null,
  );
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/nextjob/notifications/preferences", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("load failed");
        const payload = (await res.json()) as NotificationPrefs;
        setPrefs(payload);
        return null;
      })
      .catch(() => {
        // Card stays in failed state; retry happens on next page visit.
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, []);

  const save = async () => {
    if (!prefs) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/nextjob/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          digestEnabled: prefs.digestEnabled,
          pushEnabled: prefs.pushEnabled,
          emailEnabled: prefs.emailEnabled,
          quietHoursStart: prefs.quietHoursStart,
          quietHoursEnd: prefs.quietHoursEnd,
          ...(timeZone ? { timeZone } : {}),
          locale: NOTIFICATION_LOCALES.find(
            (locale) => locale === i18n.language.slice(0, 2),
          ),
        }),
      });
      if (!res.ok) throw new Error("save failed");
      toast.add({
        title: t("nextjob.notifications.saved"),
        type: "success",
      });
    } catch {
      toast.add({
        title: t("nextjob.notifications.saveFailed"),
        type: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SettingsCard id="notifications">
      <SettingsCardHeader>
        <SettingsCardTitle>
          {t("nextjob.notifications.cardTitle")}
        </SettingsCardTitle>
        <SettingsCardDescription>
          {t("nextjob.notifications.cardDesc")}
        </SettingsCardDescription>
      </SettingsCardHeader>
      {isLoading ? (
        <SettingsCardContent
          className="flex items-center gap-2 text-sm"
          aria-busy="true"
        >
          <Spinner className="size-4" />
          <span className="text-muted-foreground">…</span>
        </SettingsCardContent>
      ) : prefs ? (
        <>
          <SettingsCardContent>
            <FieldGroup>
              <Field orientation="horizontal">
                <div className="flex flex-col gap-0.5">
                  <FieldLabel htmlFor="notif-digest-switch">
                    {t("nextjob.notifications.digest")}
                  </FieldLabel>
                  <FieldDescription>
                    {t("nextjob.notifications.digestDesc")}
                  </FieldDescription>
                </div>
                <Switch
                  aria-label={t("nextjob.notifications.digest")}
                  checked={prefs.digestEnabled}
                  id="notif-digest-switch"
                  onCheckedChange={(checked) =>
                    setPrefs((previous) =>
                      previous
                        ? { ...previous, digestEnabled: checked }
                        : previous,
                    )
                  }
                />
              </Field>
              <Field orientation="horizontal">
                <div className="flex flex-col gap-0.5">
                  <FieldLabel htmlFor="notif-push-switch">
                    {t("nextjob.notifications.push")}
                  </FieldLabel>
                  <FieldDescription>
                    {t("nextjob.notifications.pushDesc")}
                  </FieldDescription>
                </div>
                <Switch
                  aria-label={t("nextjob.notifications.push")}
                  checked={prefs.pushEnabled}
                  disabled={!prefs.digestEnabled}
                  id="notif-push-switch"
                  onCheckedChange={(checked) =>
                    setPrefs((previous) =>
                      previous
                        ? { ...previous, pushEnabled: checked }
                        : previous,
                    )
                  }
                />
              </Field>
              <Field orientation="horizontal">
                <div className="flex flex-col gap-0.5">
                  <FieldLabel htmlFor="notif-email-switch">
                    {t("nextjob.notifications.email")}
                  </FieldLabel>
                  <FieldDescription>
                    {t("nextjob.notifications.emailDesc")}
                  </FieldDescription>
                </div>
                <Switch
                  aria-label={t("nextjob.notifications.email")}
                  checked={prefs.emailEnabled}
                  disabled={!prefs.digestEnabled}
                  id="notif-email-switch"
                  onCheckedChange={(checked) =>
                    setPrefs((previous) =>
                      previous
                        ? { ...previous, emailEnabled: checked }
                        : previous,
                    )
                  }
                />
              </Field>
              <Field>
                <FieldLabel>{t("nextjob.notifications.quietHours")}</FieldLabel>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={prefs.quietHoursStart}
                    onValueChange={(value) =>
                      setPrefs((previous) =>
                        previous
                          ? { ...previous, quietHoursStart: value ?? "22:00" }
                          : previous,
                      )
                    }
                  >
                    <SelectTrigger
                      aria-label={t("nextjob.notifications.quietStartAria")}
                      className="w-28"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      {TIME_OPTIONS.map((time) => (
                        <SelectItem key={time} value={time}>
                          {time}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Icons.ArrowRight className="text-muted-foreground size-4 rtl:rotate-180" />
                  <Select
                    value={prefs.quietHoursEnd}
                    onValueChange={(value) =>
                      setPrefs((previous) =>
                        previous
                          ? { ...previous, quietHoursEnd: value ?? "07:00" }
                          : previous,
                      )
                    }
                  >
                    <SelectTrigger
                      aria-label={t("nextjob.notifications.quietEndAria")}
                      className="w-28"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      {TIME_OPTIONS.map((time) => (
                        <SelectItem key={time} value={time}>
                          {time}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <FieldDescription>
                  {t("nextjob.notifications.quietHoursHint")}
                  {timeZone
                    ? ` ${t("nextjob.notifications.timeZoneHint", { timeZone })}`
                    : null}
                </FieldDescription>
              </Field>
            </FieldGroup>
          </SettingsCardContent>
          <SettingsCardFooter>
            <Button disabled={isSaving} onClick={() => void save()}>
              {isSaving && <Spinner data-icon="inline-start" />}
              {isSaving
                ? t("nextjob.notifications.saving")
                : t("nextjob.notifications.save")}
            </Button>
          </SettingsCardFooter>
        </>
      ) : (
        <SettingsCardContent className="flex items-center gap-2 text-sm">
          <Icons.AlertCircle className="text-muted-foreground size-4" />
          <span className="text-muted-foreground">
            {t("nextjob.notifications.loadFailed")}
          </span>
        </SettingsCardContent>
      )}
    </SettingsCard>
  );
};
