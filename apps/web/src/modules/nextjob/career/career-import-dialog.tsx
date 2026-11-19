"use client";

import { useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@workspace/ui-web/attachment";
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
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

type ImportFormat = "text" | "json_resume";

// Arabic quantity agreement: 1 -> singular + "واحد", 2 -> dual, 3-10 -> plural, 11+ -> singular.
function arabicQuantity(
  count: number,
  forms: readonly [string, string, string],
): string {
  if (count === 1) {
    return `${forms[0]} واحد`;
  }
  if (count === 2) {
    return forms[1];
  }
  if (count === 0 || (count >= 3 && count <= 10)) {
    return `${count} ${forms[2]}`;
  }
  return `${count} ${forms[0]}`;
}

const IMPORT_FORMAT_OPTIONS: readonly ImportFormat[] = ["text", "json_resume"];

const IMPORT_PREFIX = "nextjob.career.import";

interface CareerImportDialogProps {
  readonly isImportOpen: boolean;
  readonly onImportOpenChange: (open: boolean) => void;
  readonly onSuccessMessage: (message: string) => void;
  readonly onRefresh: () => Promise<void>;
}

/**
 * The resume-import modal, split out of the quick-add panel so its chunk
 * only loads after the first "Import resume" click (next/dynamic in the
 * panel keeps the gateway card on the initial career bundle).
 */
export function CareerImportDialog({
  isImportOpen,
  onImportOpenChange,
  onSuccessMessage,
  onRefresh,
}: CareerImportDialogProps) {
  const { t, i18n } = useTranslation("dashboard");
  const [format, setFormat] = useState<ImportFormat>("text");
  const [fileName, setFileName] = useState("resume-import.txt");
  const [selectedFileSizeKb, setSelectedFileSizeKb] = useState<number | null>(
    null,
  );
  const [content, setContent] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  // AI extraction applies to free text; a JSON Resume is already structured.
  const [useAi, setUseAi] = useState(false);
  const isAiImport = useAi && format === "text";
  const [dialogError, setDialogError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Arabic builds its quantity phrases through the arabicQuantity helper
  // (singular/dual/plural agreement), passing the composed phrases through
  // interpolation; en/es pluralize the conflict wording inline.
  const buildImportedSummary = (count: number, conflicts: number): string => {
    if (i18n.language.startsWith("ar")) {
      return t(`${IMPORT_PREFIX}.importedSummary`, {
        items: arabicQuantity(count, ["عنصر", "عنصران", "عناصر"]),
        conflicts: arabicQuantity(conflicts, ["تعارض", "تعارضان", "تعارضات"]),
      });
    }
    return t(`${IMPORT_PREFIX}.importedSummary`, {
      count,
      conflicts,
      conflictSuffix: conflicts === 1 ? "" : "s",
      detectedSuffix: conflicts === 1 ? "" : "s",
    });
  };

  function handleDialogOpenChange(open: boolean) {
    if (!open) {
      setDialogError(null);
    }
    onImportOpenChange(open);
  }

  async function handleImportSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDialogError(null);
    const trimmed = content.trim();
    if (!trimmed) {
      setDialogError(t(`${IMPORT_PREFIX}.emptyContentError`));
      return;
    }

    setIsImporting(true);
    try {
      const endpoint = isAiImport
        ? "/api/nextjob/career/import-ai"
        : "/api/nextjob/career/import";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          fileName: fileName.trim() || "resume-import.txt",
          content: trimmed,
        }),
      });

      if (!response.ok) {
        throw new Error(
          response.status === 429
            ? t(`${IMPORT_PREFIX}.rateLimitedError`)
            : t(`${IMPORT_PREFIX}.importFailedError`),
        );
      }

      const result = (await response.json()) as {
        conflictCount?: number;
        importedClaims?: unknown[];
        aiAssisted?: boolean;
        aiSkippedReason?: "too_long";
      };
      const importedCount = Array.isArray(result.importedClaims)
        ? result.importedClaims.length
        : 0;
      const conflicts = result.conflictCount ?? 0;

      await onRefresh();
      onImportOpenChange(false);
      setContent("");
      setSelectedFileSizeKb(null);
      setDialogError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      const summary = buildImportedSummary(importedCount, conflicts);
      // The server falls back to the standard parser without AI consent,
      // without a configured model, or when extraction fails; say so.
      onSuccessMessage(
        isAiImport
          ? `${summary} ${
              result.aiAssisted
                ? t(`${IMPORT_PREFIX}.aiUsedNotice`)
                : result.aiSkippedReason === "too_long"
                  ? t(`${IMPORT_PREFIX}.aiTooLongNotice`)
                  : t(`${IMPORT_PREFIX}.aiNotUsedNotice`)
            }`
          : summary,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t(`${IMPORT_PREFIX}.importFailedError`);
      setDialogError(message);
    } finally {
      setIsImporting(false);
    }
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setDialogError(null);
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".pdf") || lowerName.endsWith(".docx")) {
      setDialogError(t(`${IMPORT_PREFIX}.binaryFileError`));
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    try {
      const text = await file.text();
      setFileName(file.name);
      setSelectedFileSizeKb(Math.max(1, Math.round(file.size / 1024)));
      if (lowerName.endsWith(".json")) {
        setFormat("json_resume");
      } else {
        setFormat("text");
      }
      setContent(text);
    } catch {
      setDialogError(t(`${IMPORT_PREFIX}.fileReadError`));
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleClearAttachment() {
    setFileName("resume-import.txt");
    setSelectedFileSizeKb(null);
    setContent("");
    setDialogError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <Dialog open={isImportOpen} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-h-[85vh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(`${IMPORT_PREFIX}.dialogTitle`)}</DialogTitle>
          <DialogDescription>
            {t(`${IMPORT_PREFIX}.dialogDesc`)}
          </DialogDescription>
        </DialogHeader>

        {dialogError ? (
          <Alert variant="destructive" role="alert">
            <Icons.AlertCircle />
            <AlertDescription>{dialogError}</AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleImportSubmit} className="flex flex-col gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel id="import-source-format-label">
                {t(`${IMPORT_PREFIX}.sourceFormatLabel`)}
              </FieldLabel>
              <ToggleGroup
                aria-labelledby="import-source-format-label"
                variant="outline"
                size="sm"
                multiple={false}
                value={[format]}
                onValueChange={(values) => {
                  const matched = IMPORT_FORMAT_OPTIONS.find(
                    (item) => item === values[0],
                  );
                  if (matched) setFormat(matched);
                }}
              >
                {IMPORT_FORMAT_OPTIONS.map((key) => (
                  <ToggleGroupItem key={key} value={key}>
                    {t(`${IMPORT_PREFIX}.formatLabels.${key}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="import-file-name">
                  {t(`${IMPORT_PREFIX}.sourceLabel`)}
                </FieldLabel>
                <Input
                  id="import-file-name"
                  value={fileName}
                  onChange={(event) => setFileName(event.target.value)}
                  placeholder="resume-2026.txt"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="import-file-picker">
                  {t(`${IMPORT_PREFIX}.loadFileLabel`)}
                </FieldLabel>
                <Input
                  ref={fileInputRef}
                  id="import-file-picker"
                  type="file"
                  accept=".txt,.md,.json,.csv"
                  onChange={handleFileUpload}
                />
              </Field>
            </div>

            {(selectedFileSizeKb !== null || content.trim().length > 0) && (
              <Attachment size="sm" className="w-full justify-between">
                <AttachmentMedia>
                  <Icons.FileText className="text-primary" />
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{fileName}</AttachmentTitle>
                  <AttachmentDescription>
                    {t(`${IMPORT_PREFIX}.formatLabels.${format}`)}
                    {selectedFileSizeKb !== null
                      ? ` · ${selectedFileSizeKb} ${t(`${IMPORT_PREFIX}.kbUnit`)}`
                      : ` · ${t(`${IMPORT_PREFIX}.charsUnit`, {
                          count: content.trim().length,
                        })}`}
                  </AttachmentDescription>
                </AttachmentContent>
                <AttachmentActions>
                  <AttachmentAction
                    type="button"
                    onClick={handleClearAttachment}
                    aria-label={t(`${IMPORT_PREFIX}.clearFileAria`)}
                  >
                    <Icons.X />
                  </AttachmentAction>
                </AttachmentActions>
              </Attachment>
            )}

            <Field>
              <FieldLabel htmlFor="import-content">
                {t(`${IMPORT_PREFIX}.contentLabel`)}
              </FieldLabel>
              <Textarea
                id="import-content"
                rows={7}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder={t(`${IMPORT_PREFIX}.contentPlaceholder`)}
              />
            </Field>

            {format === "text" ? (
              <Field orientation="horizontal">
                <Checkbox
                  id="import-use-ai"
                  checked={useAi}
                  onCheckedChange={setUseAi}
                  disabled={isImporting}
                />
                <FieldContent>
                  <FieldLabel htmlFor="import-use-ai">
                    {t(`${IMPORT_PREFIX}.useAiLabel`)}
                  </FieldLabel>
                  <FieldDescription>
                    {t(`${IMPORT_PREFIX}.useAiHint`)}
                  </FieldDescription>
                </FieldContent>
              </Field>
            ) : null}
          </FieldGroup>

          <DialogFooter className="bg-background sticky bottom-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
            >
              {t(`${IMPORT_PREFIX}.cancel`)}
            </Button>
            <Button type="submit" disabled={isImporting}>
              {isImporting && <Spinner data-icon="inline-start" />}
              <span>
                {isImporting
                  ? t(`${IMPORT_PREFIX}.importing`)
                  : t(`${IMPORT_PREFIX}.importSubmit`)}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
