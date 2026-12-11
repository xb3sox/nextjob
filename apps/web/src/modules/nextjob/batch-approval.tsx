"use client";

import { useState } from "react";

import { MAX_BATCH_APPROVAL_ITEMS } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Checkbox } from "@workspace/ui-web/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@workspace/ui-web/collapsible";
import { Icons } from "@workspace/ui-web/icons";
import { Spinner } from "@workspace/ui-web/spinner";

import type {
  applicationItemSchema,
  batchApprovalResultSchema,
  tailoredDocumentItemSchema,
} from "@workspace/api/schema";
import type { ReactNode } from "react";
import type * as z from "zod";

const KEY_PREFIX = "nextjob.applications.workspace.batch";

interface BatchApprovalProps {
  readonly applications: ApplicationItem[];
  readonly documents: TailoredDocumentItem[];
  /** Called after the request; the parent refreshes and reports. */
  readonly onSettled: (results: BatchApprovalResult[] | null) => Promise<void>;
}

/**
 * Review and approve several prepared applications in one pass. Every item
 * shows the changes it will send and the hash of that payload; the request
 * carries the hash shown, so an approval binds to what was reviewed.
 */
export const BatchApproval = ({
  applications,
  documents,
  onSettled,
}: BatchApprovalProps) => {
  const { t } = useTranslation("dashboard");
  const items = pendingItems(applications, documents);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [results, setResults] = useState<BatchApprovalResult[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (items.length < 2 && results.length === 0) return null;

  const selected = items.filter(({ app }) => selectedIds.includes(app.id));
  // A request takes at most MAX_BATCH_APPROVAL_ITEMS; "select all" fills
  // up to that cap and further checkboxes stay disabled until one clears.
  const selectableCount = Math.min(items.length, MAX_BATCH_APPROVAL_ITEMS);
  const allSelected = items.length > 0 && selected.length >= selectableCount;
  const isAtCap = selected.length >= MAX_BATCH_APPROVAL_ITEMS;

  const toggle = (id: string, checked: boolean) =>
    setSelectedIds((prev) =>
      checked
        ? prev.length >= MAX_BATCH_APPROVAL_ITEMS
          ? prev
          : [...prev, id]
        : prev.filter((value) => value !== id),
    );

  const handleApprove = async () => {
    if (isSubmitting || selected.length === 0) return;
    setIsSubmitting(true);
    let settled: BatchApprovalResult[] | null = null;
    try {
      const res = await fetch("/api/nextjob/applications/approve-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: selected.map(({ app, doc }) => ({
            applicationId: app.id,
            payloadHash: doc.payloadHash,
          })),
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          results: BatchApprovalResult[];
        };
        settled = payload.results;
        setResults(payload.results);
        setSelectedIds([]);
      }
    } catch {
      // Reported by the parent through a null result.
    } finally {
      setIsSubmitting(false);
    }
    await onSettled(settled);
  };

  const labelFor = (applicationId: string): string => {
    const app = applications.find((a) => a.id === applicationId);
    return app ? `${app.roleTitle} · ${app.company}` : applicationId;
  };

  return (
    <section
      aria-labelledby="batch-approval-title"
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="batch-approval-title" className="text-sm font-semibold">
            {t(`${KEY_PREFIX}.title`, { n: items.length })}
          </h2>
          <p className="text-muted-foreground text-xs">
            {t(`${KEY_PREFIX}.description`)}
          </p>
          {items.length > MAX_BATCH_APPROVAL_ITEMS && (
            <p className="text-muted-foreground text-xs">
              {t(`${KEY_PREFIX}.capHint`, { max: MAX_BATCH_APPROVAL_ITEMS })}
            </p>
          )}
        </div>
        {items.length > 0 && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setSelectedIds(
                  allSelected
                    ? []
                    : items
                        .slice(0, MAX_BATCH_APPROVAL_ITEMS)
                        .map((i) => i.app.id),
                )
              }
            >
              {t(`${KEY_PREFIX}.${allSelected ? "clearAll" : "selectAll"}`)}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selected.length === 0 || isSubmitting}
              onClick={() => void handleApprove()}
            >
              {isSubmitting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Icons.CheckCircle2 data-icon="inline-start" />
              )}
              <span>
                {t(`${KEY_PREFIX}.approveSelected`, {
                  n: selected.length,
                })}
              </span>
            </Button>
          </div>
        )}
      </div>

      <ul className="flex flex-col divide-y">
        {items.map(({ app, doc }) => {
          const sent = doc.statements.filter((s) => s.status !== "rejected");
          const changeCount = sent.filter(
            (s) => s.proposedText !== s.originalText,
          ).length;
          const checkboxId = `batch-approve-${app.id}`;
          return (
            <li key={app.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox
                  id={checkboxId}
                  checked={selectedIds.includes(app.id)}
                  disabled={isAtCap && !selectedIds.includes(app.id)}
                  onCheckedChange={(checked) => toggle(app.id, checked)}
                />
                <label
                  htmlFor={checkboxId}
                  className="min-w-0 flex-1 text-sm font-medium"
                >
                  {app.roleTitle} · {app.company}
                </label>
                <Badge variant="outline" className="font-mono text-xs">
                  {t(`${KEY_PREFIX}.payloadHash`, {
                    hash: doc.payloadHash.slice(0, 12),
                  })}
                </Badge>
              </div>
              <Collapsible>
                <CollapsibleTrigger
                  render={<Button type="button" size="xs" variant="ghost" />}
                >
                  <Icons.ChevronDown data-icon="inline-start" />
                  <span>
                    {t(`${KEY_PREFIX}.showChanges`, { n: changeCount })}
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  {/* Everything the payload hash covers: summary, every
                      statement that is not rejected, and the cover letter. */}
                  <div className="flex flex-col gap-3 py-2 text-xs">
                    {doc.summary && (
                      <PayloadBlock label={t(`${KEY_PREFIX}.summaryLabel`)}>
                        <p className="whitespace-pre-line">{doc.summary}</p>
                      </PayloadBlock>
                    )}
                    {sent.length > 0 && (
                      <PayloadBlock label={t(`${KEY_PREFIX}.statementsLabel`)}>
                        <ul className="flex flex-col gap-2">
                          {sent.map((s) =>
                            s.proposedText === s.originalText ? (
                              <li key={s.id}>
                                <span className="sr-only">
                                  {t(`${KEY_PREFIX}.unchanged`)}
                                </span>
                                {s.proposedText}
                              </li>
                            ) : (
                              <li key={s.id} className="flex flex-col gap-1">
                                <del className="text-muted-foreground">
                                  <span className="sr-only">
                                    {t(`${KEY_PREFIX}.removed`)}
                                  </span>
                                  {s.originalText}
                                </del>
                                <ins className="no-underline">
                                  <span className="sr-only">
                                    {t(`${KEY_PREFIX}.added`)}
                                  </span>
                                  {s.proposedText}
                                </ins>
                              </li>
                            ),
                          )}
                        </ul>
                      </PayloadBlock>
                    )}
                    {doc.coverLetter && (
                      <PayloadBlock label={t(`${KEY_PREFIX}.coverLetterLabel`)}>
                        <p className="whitespace-pre-line">{doc.coverLetter}</p>
                      </PayloadBlock>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </li>
          );
        })}
      </ul>

      {results.length > 0 && (
        <div role="status" className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold">
            {t(`${KEY_PREFIX}.resultsTitle`)}
          </h3>
          <ul className="flex flex-col gap-1">
            {results.map((result) => (
              <li
                key={result.applicationId}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                {result.status === "approved" ? (
                  <Icons.CheckCircle2 className="text-success size-4" />
                ) : (
                  <Icons.AlertCircle className="text-destructive size-4" />
                )}
                <span className="font-medium">
                  {labelFor(result.applicationId)}
                </span>
                <span className="text-muted-foreground">
                  {result.receipt
                    ? t(`${KEY_PREFIX}.approvedResult`, {
                        hash: result.receipt.payloadHash.slice(0, 12),
                        event: result.receipt.eventId,
                      })
                    : t(
                        `${KEY_PREFIX}.reasons.${result.reason ?? "not_found"}`,
                      )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

const PayloadBlock = ({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) => (
  <div className="flex flex-col gap-1">
    <h3 className="text-muted-foreground text-xs font-semibold">{label}</h3>
    {children}
  </div>
);

const pendingItems = (
  applications: ApplicationItem[],
  documents: TailoredDocumentItem[],
): { app: ApplicationItem; doc: TailoredDocumentItem }[] =>
  applications.flatMap((app) => {
    if (app.uiStatus !== "Needs Approval") return [];
    const doc = documents.find((d) => d.id === app.tailoredDocumentId);
    return doc ? [{ app, doc }] : [];
  });

type ApplicationItem = z.infer<typeof applicationItemSchema>;
type TailoredDocumentItem = z.infer<typeof tailoredDocumentItemSchema>;
type BatchApprovalResult = z.infer<typeof batchApprovalResultSchema>;
