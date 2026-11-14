"use client";

import { useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Separator } from "@workspace/ui-web/separator";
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

type ConsentKey =
  | "dataProcessingConsent"
  | "aiAnalysisConsent"
  | "autoApplyConsent";

const CONSENT_KEYS: readonly ConsentKey[] = [
  "dataProcessingConsent",
  "aiAnalysisConsent",
  "autoApplyConsent",
];

interface ConsentRecord {
  readonly dataProcessingConsent: boolean;
  readonly aiAnalysisConsent: boolean;
  readonly autoApplyConsent: boolean;
}

const PRIVACY_PREFIX = "nextjob.privacy.data";

export const PrivacyDataCard = () => {
  const { t } = useTranslation("dashboard");
  const [consent, setConsent] = useState<ConsentRecord | null>(null);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [pendingKey, setPendingKey] = useState<ConsentKey | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let isActive = true;
    const loadConsent = async () => {
      try {
        const res = await fetch("/api/nextjob/privacy/consent", {
          cache: "no-store",
        });
        if (!isActive) return;
        if (!res.ok) {
          setHasLoadError(true);
          return;
        }
        const data = (await res.json()) as ConsentRecord;
        if (!isActive) return;
        setConsent(data);
      } catch {
        if (isActive) setHasLoadError(true);
      }
    };
    void loadConsent();
    return () => {
      isActive = false;
    };
  }, []);

  async function handleToggleConsent(key: ConsentKey, nextValue: boolean) {
    if (!consent || pendingKey !== null) return;
    const previous = consent;
    setConsent({ ...consent, [key]: nextValue });
    setPendingKey(key);
    try {
      const res = await fetch("/api/nextjob/privacy/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: nextValue }),
      });
      if (!res.ok) {
        setConsent(previous);
        toast.add({
          title: t(`${PRIVACY_PREFIX}.consentSaveFailed`),
          type: "error",
        });
        return;
      }
      const updated = (await res.json()) as ConsentRecord;
      setConsent(updated);
      toast.add({
        title: t(`${PRIVACY_PREFIX}.consentSaved`),
        type: "success",
      });
    } catch {
      setConsent(previous);
      toast.add({
        title: t(`${PRIVACY_PREFIX}.consentSaveFailed`),
        type: "error",
      });
    } finally {
      setPendingKey(null);
    }
  }

  async function handleExportData() {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const res = await fetch("/api/nextjob/privacy/export", {
        cache: "no-store",
      });
      if (!res.ok) {
        toast.add({
          title: t(`${PRIVACY_PREFIX}.exportFailed`),
          type: "error",
        });
        return;
      }
      const jsonText = JSON.stringify(await res.json(), null, 2);
      const blob = new Blob([jsonText], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `nextjob-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.add({ title: t(`${PRIVACY_PREFIX}.exportFailed`), type: "error" });
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <SettingsCard>
      <SettingsCardHeader>
        <SettingsCardTitle>
          {t(`${PRIVACY_PREFIX}.cardTitle`)}
        </SettingsCardTitle>
        <SettingsCardDescription>
          {t(`${PRIVACY_PREFIX}.cardDesc`)}
        </SettingsCardDescription>
      </SettingsCardHeader>

      <SettingsCardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground max-w-md text-xs">
            {t(`${PRIVACY_PREFIX}.exportDesc`)}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isExporting}
            onClick={() => void handleExportData()}
          >
            {isExporting ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Icons.Download data-icon="inline-start" />
            )}
            <span>
              {isExporting
                ? t(`${PRIVACY_PREFIX}.exporting`)
                : t(`${PRIVACY_PREFIX}.exportLabel`)}
            </span>
          </Button>
        </div>

        <Separator />

        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">
            {t(`${PRIVACY_PREFIX}.consentHeading`)}
          </p>

          {hasLoadError ? (
            <p className="text-muted-foreground text-xs">
              {t(`${PRIVACY_PREFIX}.consentLoadFailed`)}
            </p>
          ) : consent === null ? (
            <div className="text-muted-foreground flex items-center gap-2 text-xs">
              <Spinner className="size-3.5" />
              <span className="sr-only">{t(`${PRIVACY_PREFIX}.loading`)}</span>
            </div>
          ) : (
            CONSENT_KEYS.map((key) => (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="flex max-w-md flex-col gap-0.5">
                  <label
                    htmlFor={`privacy-consent-${key}`}
                    className="text-sm font-medium"
                  >
                    {t(`${PRIVACY_PREFIX}.toggles.${key}.label`)}
                  </label>
                  <p className="text-muted-foreground text-xs">
                    {t(`${PRIVACY_PREFIX}.toggles.${key}.description`)}
                  </p>
                </div>
                <Switch
                  id={`privacy-consent-${key}`}
                  checked={consent[key]}
                  disabled={pendingKey !== null}
                  onCheckedChange={(checked) =>
                    void handleToggleConsent(key, checked)
                  }
                />
              </div>
            ))
          )}
        </div>
      </SettingsCardContent>

      <SettingsCardFooter>
        {t(`${PRIVACY_PREFIX}.footerNote`)}
      </SettingsCardFooter>
    </SettingsCard>
  );
};
