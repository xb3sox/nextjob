"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Checkbox } from "@workspace/ui-web/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Spinner } from "@workspace/ui-web/spinner";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

const PREFIX = "nextjob.consentStep";

/**
 * Asks once for the candidate's consent, before NextJob processes any of
 * their data (#326). Shown while no choice is stored; both options start
 * unticked, and saving with nothing ticked is a choice too. The choice can
 * be changed later in Settings.
 */
export const ConsentStep = () => {
  const { t } = useTranslation("dashboard");
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  // Chose not to allow processing: say why the workspace stays empty.
  const [isDeclined, setIsDeclined] = useState(false);
  const [dataProcessing, setDataProcessing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isActive = true;
    const loadConsent = async () => {
      try {
        const res = await fetch("/api/nextjob/privacy/consent", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          hasChosen?: boolean;
          dataProcessingConsent?: boolean;
        };
        if (!isActive) return;
        if (data.hasChosen === false) {
          setIsOpen(true);
        } else if (data.dataProcessingConsent === false) {
          setIsDeclined(true);
        }
      } catch {
        // Not shown when the choice cannot be read; features stay gated.
      }
    };
    void loadConsent();
    return () => {
      isActive = false;
    };
  }, []);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setHasError(false);
    try {
      const res = await fetch("/api/nextjob/privacy/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataProcessingConsent: dataProcessing,
          // AI analysis only makes sense on top of processing.
          aiAnalysisConsent: dataProcessing && aiAnalysis,
          autoApplyConsent: false,
        }),
      });
      if (!res.ok) {
        setHasError(true);
        return;
      }
      setIsOpen(false);
      setIsDeclined(!dataProcessing);
      router.refresh();
    } catch {
      setHasError(true);
    } finally {
      setIsSaving(false);
    }
  };

  if (isDeclined) {
    return (
      <Alert className="mx-4 mb-4 w-auto">
        <Icons.Info />
        <AlertTitle>{t(`${PREFIX}.declinedTitle`)}</AlertTitle>
        <AlertDescription>
          <p>{t(`${PREFIX}.declinedDescription`)}</p>
          <TurboLink
            href={pathsConfig.dashboard.user.settings.index}
            className="text-primary font-medium underline-offset-4 hover:underline focus-visible:underline"
          >
            {t(`${PREFIX}.declinedAction`)}
          </TurboLink>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Dialog open={isOpen}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t(`${PREFIX}.title`)}</DialogTitle>
          <DialogDescription>{t(`${PREFIX}.description`)}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field orientation="horizontal">
            <Checkbox
              id="consent-data-processing"
              checked={dataProcessing}
              onCheckedChange={setDataProcessing}
              disabled={isSaving}
            />
            <FieldContent>
              <FieldLabel htmlFor="consent-data-processing">
                {t(`${PREFIX}.dataProcessingLabel`)}
              </FieldLabel>
              <FieldDescription>
                {t(`${PREFIX}.dataProcessingHint`)}
              </FieldDescription>
            </FieldContent>
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="consent-ai-analysis"
              checked={dataProcessing && aiAnalysis}
              onCheckedChange={setAiAnalysis}
              disabled={isSaving || !dataProcessing}
            />
            <FieldContent>
              <FieldLabel htmlFor="consent-ai-analysis">
                {t(`${PREFIX}.aiAnalysisLabel`)}
              </FieldLabel>
              <FieldDescription>
                {t(`${PREFIX}.aiAnalysisHint`)}
              </FieldDescription>
            </FieldContent>
          </Field>
        </FieldGroup>
        <p className="text-muted-foreground text-sm">
          {t(`${PREFIX}.changeLater`)}
        </p>
        {hasError && (
          <p role="alert" className="text-destructive text-sm">
            {t(`${PREFIX}.saveFailed`)}
          </p>
        )}
        <DialogFooter>
          <Button type="button" disabled={isSaving} onClick={handleSave}>
            {isSaving && <Spinner data-icon="inline-start" />}
            <span>{t(`${PREFIX}.save`)}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
