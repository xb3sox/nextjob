"use client";

import { useEffect, useRef, useState } from "react";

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

import { extractDocumentText } from "./extract-document";
import { checkImportFile } from "./import-file";

import type { ImportFileFormat } from "./import-file";

// pdf and docx are set by loading such a file (the text is read in the
// browser); they are not choices in the format toggle.
type ImportFormat = ImportFileFormat;

const IMPORT_FORMAT_OPTIONS: readonly ImportFormat[] = ["text", "json_resume"];

const IMPORT_PREFIX = "nextjob.career.import";

const DOCUMENT_ERROR_KEYS = {
  unreadable: "documentUnreadableError",
  noText: "documentNoTextError",
  tooLong: "documentTooLongError",
  tooManyPages: "documentTooManyPagesError",
  tooLarge: "documentTooLargeError",
} as const;

// Only a drag that carries files is a drop target, not a dragged text selection.
const hasFiles = (event: React.DragEvent): boolean =>
  event.dataTransfer.types.includes("Files");

// Without preventDefault the browser opens the dropped file instead of firing drop.
const handleDragOver = (event: React.DragEvent) => {
  if (hasFiles(event)) event.preventDefault();
};

/** Text to load into the form for review, e.g. the CV from the guest preview. */
export interface CareerImportPrefill {
  readonly id: string;
  readonly content: string;
  readonly fileName: string;
}

interface CareerImportDialogProps {
  readonly isImportOpen: boolean;
  readonly onImportOpenChange: (open: boolean) => void;
  readonly onSuccessMessage: (message: string) => void;
  readonly onRefresh: () => Promise<void>;
  readonly prefill?: CareerImportPrefill | null;
  /** Called after a confirmed import, with the prefill it came from (if any). */
  readonly onImported?: (prefillId: string | null) => void;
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
  prefill = null,
  onImported,
}: CareerImportDialogProps) {
  const { t } = useTranslation("dashboard");
  const [format, setFormat] = useState<ImportFormat>("text");
  const [fileName, setFileName] = useState("resume-import.txt");
  const [selectedFileSizeKb, setSelectedFileSizeKb] = useState<number | null>(
    null,
  );
  const [content, setContent] = useState("");
  // The prefill whose text is in the form: loaded once per prefill (derived
  // during render). Edits keep it (the candidate is reviewing it); loading a
  // file or clearing the form drops it.
  const [loadedPrefillId, setLoadedPrefillId] = useState<string | null>(null);
  const [seenPrefillId, setSeenPrefillId] = useState<string | null>(null);
  // A withdrawn prefill (the draft was discarded) takes its text with it.
  if (!prefill && loadedPrefillId !== null) {
    setLoadedPrefillId(null);
    setSeenPrefillId(null);
    setFileName("resume-import.txt");
    setContent("");
  }
  if (prefill && prefill.id !== seenPrefillId) {
    setSeenPrefillId(prefill.id);
    setLoadedPrefillId(prefill.id);
    setFormat("text");
    setFileName(prefill.fileName);
    setSelectedFileSizeKb(null);
    setContent(prefill.content);
  }
  const [isImporting, setIsImporting] = useState(false);
  // AI extraction applies to free text; a JSON Resume is already structured.
  const [useAi, setUseAi] = useState(false);
  // A JSON Resume is already structured; every other source is free text.
  const isAiImport = useAi && format !== "json_resume";
  const [isReadingDocument, setIsReadingDocument] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // dragenter and dragleave also fire for the form's children, so the count
  // (not a boolean) says whether the pointer is still over the form.
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [loadedNotice, setLoadedNotice] = useState("");
  // Only the most recent file choice may fill the form: a slow read of an
  // earlier file must not overwrite a later one (or a cleared form).
  const loadTokenRef = useRef(0);

  // A file dropped outside the form (the overlay, the dialog header) would
  // make the browser open it and discard the unsaved text. While the dialog is
  // open, such a drop is cancelled at the window; the form's own drop handler
  // still receives the drops meant for it.
  useEffect(() => {
    if (!isImportOpen) return;
    const blockFileNavigation = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", blockFileNavigation);
    window.addEventListener("drop", blockFileNavigation);
    return () => {
      window.removeEventListener("dragover", blockFileNavigation);
      window.removeEventListener("drop", blockFileNavigation);
    };
  }, [isImportOpen]);

  // Each count is a plural key, so every language (Arabic's dual and
  // few/many forms included) words it; the summary composes the two.
  const buildImportedSummary = (count: number, conflicts: number): string =>
    t(`${IMPORT_PREFIX}.importedSummary`, {
      items: t(`${IMPORT_PREFIX}.importedItems`, { count }),
      conflicts: t(`${IMPORT_PREFIX}.importedConflicts`, {
        count: conflicts,
      }),
    });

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
      const importedPrefillId = loadedPrefillId;
      setLoadedPrefillId(null);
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
      onImported?.(importedPrefillId);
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

  function resetFileInput() {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  // The picker and a dropped file take the same path, so both are checked and
  // read the same way.
  async function loadFile(file: File) {
    const token = ++loadTokenRef.current;
    setDialogError(null);
    setLoadedNotice("");
    const check = checkImportFile(file.name, file.size);
    if (!check.ok) {
      setDialogError(
        t(
          check.reason === "tooLarge"
            ? `${IMPORT_PREFIX}.fileTooLargeError`
            : `${IMPORT_PREFIX}.unsupportedFileError`,
        ),
      );
      resetFileInput();
      return;
    }

    const isDocument = check.format === "pdf" || check.format === "docx";
    setIsReadingDocument(isDocument);
    // The status region announces why Import is disabled while it parses.
    if (isDocument) setLoadedNotice(t(`${IMPORT_PREFIX}.readingDocument`));
    try {
      let text: string;
      if (check.format === "pdf" || check.format === "docx") {
        const result = await extractDocumentText(
          await file.arrayBuffer(),
          check.format,
        );
        if (token !== loadTokenRef.current) return;
        if (!result.ok) {
          setDialogError(
            t(`${IMPORT_PREFIX}.${DOCUMENT_ERROR_KEYS[result.reason]}`),
          );
          resetFileInput();
          return;
        }
        text = result.text;
      } else {
        text = await file.text();
        if (token !== loadTokenRef.current) return;
      }
      setLoadedPrefillId(null);
      setFileName(file.name);
      setSelectedFileSizeKb(Math.max(1, Math.round(file.size / 1024)));
      setFormat(check.format);
      setContent(text);
      setLoadedNotice(
        t(`${IMPORT_PREFIX}.fileLoadedNotice`, { name: file.name }),
      );
    } catch {
      if (token !== loadTokenRef.current) return;
      setDialogError(t(`${IMPORT_PREFIX}.fileReadError`));
      resetFileInput();
    } finally {
      // A newer file choice owns the flag from here on.
      if (token === loadTokenRef.current) setIsReadingDocument(false);
    }
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) await loadFile(file);
  }

  function handleDragEnter(event: React.DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent) {
    if (!hasFiles(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }

  async function handleDrop(event: React.DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) await loadFile(file);
  }

  function handleClearAttachment() {
    loadTokenRef.current += 1;
    setIsReadingDocument(false);
    setLoadedPrefillId(null);
    setFileName("resume-import.txt");
    setSelectedFileSizeKb(null);
    setContent("");
    setDialogError(null);
    setLoadedNotice("");
    resetFileInput();
  }

  return (
    <Dialog open={isImportOpen} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(`${IMPORT_PREFIX}.dialogTitle`)}</DialogTitle>
          <DialogDescription>
            {t(`${IMPORT_PREFIX}.dialogDesc`)}
          </DialogDescription>
        </DialogHeader>

        {loadedPrefillId ? (
          <Alert>
            <Icons.Info />
            <AlertDescription>
              {t(`${IMPORT_PREFIX}.guestPrefillNotice`)}
            </AlertDescription>
          </Alert>
        ) : null}

        {dialogError ? (
          <Alert variant="destructive" role="alert">
            <Icons.AlertCircle />
            <AlertDescription>{dialogError}</AlertDescription>
          </Alert>
        ) : null}

        <form
          onSubmit={handleImportSubmit}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          data-dragging={isDragging || undefined}
          aria-busy={isReadingDocument || isImporting}
          className="data-[dragging]:bg-muted data-[dragging]:ring-ring flex flex-col gap-4 rounded-md data-[dragging]:ring-2 data-[dragging]:ring-offset-8"
        >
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
                  accept=".txt,.md,.json,.csv,.pdf,.docx"
                  onChange={handleFileUpload}
                  aria-describedby="import-file-hint"
                />
                <p
                  id="import-file-hint"
                  className="text-muted-foreground text-xs"
                >
                  {isReadingDocument ? (
                    <span className="inline-flex items-center gap-2">
                      <Spinner className="size-3" />
                      {t(`${IMPORT_PREFIX}.readingDocument`)}
                    </span>
                  ) : (
                    t(`${IMPORT_PREFIX}.dropHint`)
                  )}
                </p>
                <p role="status" className="sr-only">
                  {loadedNotice}
                </p>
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

            {format !== "json_resume" ? (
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

          <DialogFooter className="bg-popover sticky bottom-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
            >
              {t(`${IMPORT_PREFIX}.cancel`)}
            </Button>
            <Button type="submit" disabled={isImporting || isReadingDocument}>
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
