"use client";

import { useState } from "react";

import { track } from "@workspace/analytics-web";
import {
  APPLICATION_IMPORT_EXAMPLE_CSV,
  APPLICATION_IMPORT_MAX_ROWS,
} from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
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
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";

import type {
  applicationUiStatusSchema,
  applicationImportIssueSchema,
  applicationImportPreviewRowSchema,
  applicationImportPreviewSchema,
  applicationImportResultSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type ImportPreview = z.infer<typeof applicationImportPreviewSchema>;
type ImportPreviewRow = z.infer<typeof applicationImportPreviewRowSchema>;
type ImportIssue = z.infer<typeof applicationImportIssueSchema>;
type ImportResult = z.infer<typeof applicationImportResultSchema>;
type RowStatus = ImportPreviewRow["status"];
type ApplicationUiStatus = z.infer<typeof applicationUiStatusSchema>;

const PREFIX = "nextjob.applications.import";
const MAX_CSV_CHARS = 262_144;
const STATUS_ORDER: readonly RowStatus[] = [
  "valid",
  "ambiguous",
  "duplicate",
  "invalid",
];
/** Labels shared with the workspace status badges. */
const STAGE_LABEL_KEYS = {
  Saved: "saved",
  Preparing: "preparing",
  "Needs Approval": "needsApproval",
  Ready: "ready",
  Submitting: "submitting",
  "Submission Uncertain": "submissionUncertain",
  Confirmed: "confirmed",
  Interview: "interview",
  Offer: "offer",
  Rejected: "rejected",
  Withdrawn: "withdrawn",
  Failed: "failed",
} as const satisfies Record<ApplicationUiStatus, string>;
const STATUS_VARIANT = {
  valid: "success",
  ambiguous: "warning",
  duplicate: "outline",
  invalid: "destructive",
} as const;

const downloadExampleCsv = () => {
  // The byte-order mark makes spreadsheet apps read the Arabic as UTF-8.
  const blob = new Blob(["﻿", APPLICATION_IMPORT_EXAMPLE_CSV, "\n"], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "nextjob-applications-example.csv";
  link.click();
  URL.revokeObjectURL(url);
};

interface ApplicationImportDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onImported: (result: ImportResult) => Promise<void>;
}

/**
 * Imports past applications from a CSV in three steps the candidate
 * controls: paste or load the file, preview every row, import the rows
 * ticked. The CSV stays in the box until the import succeeds, so a fix or
 * a retry never starts over. Analytics only ever get counts.
 */
export function ApplicationImportDialog({
  open,
  onOpenChange,
  onImported,
}: ApplicationImportDialogProps) {
  const { t } = useTranslation("dashboard");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const reset = () => {
    setCsv("");
    setPreview(null);
    setSelected(new Set());
    setResult(null);
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (isBusy) return;
    if (!next && result) reset();
    onOpenChange(next);
  };

  const handleCsvChange = (value: string) => {
    setCsv(value);
    // An edit makes the preview stale; the text itself is kept.
    setPreview(null);
    setSelected(new Set());
    setError(null);
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_CSV_CHARS) {
      setError(t(`${PREFIX}.fileTooLarge`));
      return;
    }
    handleCsvChange(await file.text());
  };

  const handlePreview = async () => {
    if (isBusy || csv.trim().length === 0) return;
    if (csv.length > MAX_CSV_CHARS) {
      setError(t(`${PREFIX}.fileTooLarge`));
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/nextjob/applications/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      if (!res.ok) {
        setError(t(`${PREFIX}.previewFailed`));
        return;
      }
      const data = (await res.json()) as ImportPreview;
      setPreview(data);
      setSelected(
        new Set(
          data.rows
            .filter((row) => row.status === "valid")
            .map((row) => row.rowNumber),
        ),
      );
    } catch {
      setError(t(`${PREFIX}.previewFailed`));
    } finally {
      setIsBusy(false);
    }
  };

  const handleImport = async () => {
    if (isBusy || selected.size === 0) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/nextjob/applications/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, rowNumbers: [...selected] }),
      });
      if (!res.ok) {
        setError(t(`${PREFIX}.importFailed`));
        return;
      }
      const data = (await res.json()) as ImportResult;
      setResult(data);
      track("applications_imported", {
        importedCount: data.importedCount,
        skippedCount: data.skipped.length,
      });
      await onImported(data);
    } catch {
      setError(t(`${PREFIX}.importFailed`));
    } finally {
      setIsBusy(false);
    }
  };

  const toggleRow = (rowNumber: number, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(rowNumber);
      else next.delete(rowNumber);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(`${PREFIX}.title`)}</DialogTitle>
          <DialogDescription>{t(`${PREFIX}.description`)}</DialogDescription>
        </DialogHeader>

        {result ? (
          <ImportResultSummary result={result} />
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            <ImportSource
              csv={csv}
              disabled={isBusy}
              onCsvChange={handleCsvChange}
              onFile={handleFile}
            />
            {preview && (
              <ImportPreviewList
                preview={preview}
                selected={selected}
                disabled={isBusy}
                onToggle={toggleRow}
              />
            )}
          </div>
        )}

        {error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => handleOpenChange(false)}>
              {t(`${PREFIX}.done`)}
            </Button>
          ) : preview && preview.rows.length > 0 ? (
            <Button
              onClick={() => void handleImport()}
              disabled={isBusy || selected.size === 0}
            >
              {isBusy && <Spinner data-icon="inline-start" />}
              {isBusy
                ? t(`${PREFIX}.importing`)
                : t(`${PREFIX}.importSelected`, { count: selected.size })}
            </Button>
          ) : (
            <Button
              onClick={() => void handlePreview()}
              disabled={isBusy || csv.trim().length === 0}
            >
              {isBusy && <Spinner data-icon="inline-start" />}
              {isBusy ? t(`${PREFIX}.previewing`) : t(`${PREFIX}.preview`)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportSource({
  csv,
  disabled,
  onCsvChange,
  onFile,
}: {
  readonly csv: string;
  readonly disabled: boolean;
  readonly onCsvChange: (value: string) => void;
  readonly onFile: (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => Promise<void>;
}) {
  const { t } = useTranslation("dashboard");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {t(`${PREFIX}.columnsHelp`)}
        </p>
        <Button size="sm" variant="outline" onClick={downloadExampleCsv}>
          <Icons.Download data-icon="inline-start" />
          {t(`${PREFIX}.downloadExample`)}
        </Button>
      </div>
      <Field>
        <FieldLabel htmlFor="application-import-file">
          {t(`${PREFIX}.fileLabel`)}
        </FieldLabel>
        <Input
          id="application-import-file"
          type="file"
          accept=".csv,text/csv"
          disabled={disabled}
          onChange={(event) => void onFile(event)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="application-import-csv">
          {t(`${PREFIX}.pasteLabel`)}
        </FieldLabel>
        <Textarea
          id="application-import-csv"
          dir="auto"
          rows={6}
          value={csv}
          maxLength={MAX_CSV_CHARS}
          disabled={disabled}
          onChange={(event) => onCsvChange(event.target.value)}
          // Fixed size: a long CSV line must wrap, not widen the dialog.
          className="field-sizing-fixed max-h-60 min-w-0 font-mono text-xs"
        />
        <FieldDescription>{t(`${PREFIX}.selfReportedNote`)}</FieldDescription>
      </Field>
    </>
  );
}

export function ImportPreviewList({
  preview,
  selected,
  disabled,
  onToggle,
}: {
  readonly preview: ImportPreview;
  readonly selected: ReadonlySet<number>;
  readonly disabled: boolean;
  readonly onToggle: (rowNumber: number, checked: boolean) => void;
}) {
  const { t } = useTranslation("dashboard");

  if (preview.fileIssues.length > 0) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertDescription>
          <ul className="list-inside list-disc">
            {preview.fileIssues.map((issue) => (
              <li key={`${issue.field}-${issue.code}`}>
                {t(`${PREFIX}.issues.${issue.code}`, {
                  field: t(`${PREFIX}.fields.${issue.field}`),
                  max: APPLICATION_IMPORT_MAX_ROWS,
                })}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </Alert>
    );
  }

  if (preview.rows.length === 0) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {t(`${PREFIX}.noRows`)}
      </p>
    );
  }

  const counts = Object.fromEntries(
    STATUS_ORDER.map((status) => [
      status,
      preview.rows.filter((row) => row.status === status).length,
    ]),
  );

  return (
    <section
      aria-labelledby="application-import-preview-title"
      className="flex flex-col gap-3"
    >
      <h3 id="application-import-preview-title" className="text-sm font-medium">
        {t(`${PREFIX}.previewTitle`)}
      </h3>
      <p role="status" className="text-muted-foreground text-sm">
        {t(`${PREFIX}.summary`, counts)}
      </p>
      <ul className="divide-border flex flex-col divide-y rounded-md border">
        {preview.rows.map((row) => (
          <ImportPreviewItem
            key={row.rowNumber}
            row={row}
            checked={selected.has(row.rowNumber)}
            disabled={disabled}
            onToggle={onToggle}
          />
        ))}
      </ul>
    </section>
  );
}

function ImportPreviewItem({
  row,
  checked,
  disabled,
  onToggle,
}: {
  readonly row: ImportPreviewRow;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: (rowNumber: number, checked: boolean) => void;
}) {
  const { t } = useTranslation("dashboard");
  const id = `application-import-row-${row.rowNumber}`;
  const isSelectable = row.status === "valid";
  const unknown = t(`${PREFIX}.unknownDate`);

  return (
    <li className="p-3">
      <Field orientation="horizontal">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled || !isSelectable}
          onCheckedChange={(value) => onToggle(row.rowNumber, value)}
          aria-describedby={`${id}-details`}
        />
        <FieldContent className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <FieldLabel htmlFor={id} className="min-w-0 break-words" dir="auto">
              {row.role || t(`${PREFIX}.missingValue`)} ·{" "}
              {row.company || t(`${PREFIX}.missingValue`)}
            </FieldLabel>
            <Badge variant={STATUS_VARIANT[row.status]}>
              {t(`${PREFIX}.status.${row.status}`)}
            </Badge>
          </div>
          <FieldDescription id={`${id}-details`}>
            {t(`${PREFIX}.rowDetails`, {
              row: row.rowNumber,
              stage: row.stage
                ? t(
                    `nextjob.applications.workspace.statuses.${STAGE_LABEL_KEYS[row.stage]}`,
                  )
                : t(`${PREFIX}.missingValue`),
              applied: row.appliedDate ?? unknown,
            })}
            {row.followUpDate &&
              ` · ${t(`${PREFIX}.followUpOn`, {
                date: row.followUpDate,
                zone: row.timeZone ?? "UTC",
              })}`}
          </FieldDescription>
          {row.issues.length > 0 && (
            <ul className="text-destructive text-xs">
              {row.issues.map((issue) => (
                <li key={`${issue.field}-${issue.code}`}>
                  <IssueText issue={issue} />
                </li>
              ))}
            </ul>
          )}
        </FieldContent>
      </Field>
    </li>
  );
}

function IssueText({ issue }: { readonly issue: ImportIssue }) {
  const { t } = useTranslation("dashboard");
  return (
    <>
      {t(`${PREFIX}.issues.${issue.code}`, {
        field: t(`${PREFIX}.fields.${issue.field}`),
      })}
    </>
  );
}

export function ImportResultSummary({
  result,
}: {
  readonly result: ImportResult;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <div role="status" className="flex flex-col gap-1">
      <p className="font-medium">
        {t(`${PREFIX}.resultTitle`, { count: result.importedCount })}
      </p>
      {result.skipped.length > 0 && (
        <p className="text-muted-foreground text-sm">
          {t(`${PREFIX}.resultSkipped`, {
            count: result.skipped.length,
            rows: result.skipped.map((s) => s.rowNumber).join(", "),
          })}
        </p>
      )}
    </div>
  );
}
