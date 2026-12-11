"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTable } from "@tanstack/react-table";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryState } from "nuqs";
import { useCallback, useMemo, useState } from "react";

import { track } from "@workspace/analytics-web";
import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import {
  DataTable,
  features,
  type DataTableFeatures,
} from "@workspace/ui-web/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Field, FieldDescription, FieldLabel } from "@workspace/ui-web/field";
import { useBreakpoint } from "@workspace/ui-web/hooks/use-media-query";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";
import { Separator } from "@workspace/ui-web/separator";
import { Sheet, SheetContent } from "@workspace/ui-web/sheet";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui-web/tabs";
import { Textarea } from "@workspace/ui-web/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui-web/tooltip";

import { pathsConfig } from "~/config/paths";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { TurboLink } from "~/modules/common/turbo-link";

import { applicationAnalyticsQueryKey } from "./application-analytics-query";
import { ApplicationReplies } from "./application-replies";
import { BatchApproval } from "./batch-approval";
import { InlineNotice } from "./inline-notice";
import { InsightsDisclosure } from "./insights-disclosure";
import { ReceiptEmpty } from "./receipt-empty";
import { ReceiptHashCopy } from "./receipt-hash-copy";
import { RemindersStrip } from "./reminders-strip";
import { getSafeExternalUrl } from "./safe-url";

import type { PipelineDatum } from "./charts/pipeline-chart";

// Charts load recharts (a large client bundle); they are split out of the
// route chunk and show a skeleton until they arrive.
const PipelineChart = dynamic(
  () => import("./charts/pipeline-chart").then((m) => m.PipelineChart),
  {
    loading: () => <Skeleton className="h-48 w-full rounded-md" />,
  },
);
const PipelineAnalyticsCard = dynamic(
  () =>
    import("./pipeline-analytics-card").then((m) => m.PipelineAnalyticsCard),
  {
    loading: () => <Skeleton className="h-64 w-full rounded-md" />,
  },
);

// The diff viewer is a 600-line client tree; split it out of the route
// chunk. It only renders once a document panel is open.
const VisualDiffViewer = dynamic(
  () => import("./visual-diff-viewer").then((m) => m.VisualDiffViewer),
  {
    loading: () => (
      <div className="flex justify-center py-8">
        <Spinner className="size-5" />
      </div>
    ),
  },
);

import type { ColumnDef } from "@tanstack/react-table";
import type {
  applicationItemSchema,
  batchApprovalResultSchema,
  pendingReplySchema,
  applicationUiStatusSchema,
  tailoredDocumentItemSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type ApplicationItem = z.infer<typeof applicationItemSchema>;
type TailoredDocumentItem = z.infer<typeof tailoredDocumentItemSchema>;
type ApplicationUiStatus = z.infer<typeof applicationUiStatusSchema>;

/**
 * Status colors: success = done well, warning = waiting on the candidate,
 * destructive = it failed, secondary (brand) = a milestone to notice,
 * outline = in progress or neutral.
 */
function getStatusBadgeVariant(status: ApplicationUiStatus) {
  if (status === "Confirmed" || status === "Offer") return "success";
  if (status === "Rejected" || status === "Failed") return "destructive";
  if (
    status === "Needs Approval" ||
    status === "Ready" ||
    status === "Submission Uncertain"
  ) {
    return "warning";
  }
  if (status === "Interview") return "secondary";
  return "outline";
}

const POST_SUBMISSION_READONLY_STATUSES: ReadonlySet<ApplicationUiStatus> =
  new Set<ApplicationUiStatus>([
    "Confirmed",
    "Submission Uncertain",
    "Interview",
    "Offer",
    "Rejected",
    "Withdrawn",
    "Failed",
  ]);

type PipelineGroupId = "all" | "review" | "active" | "closed";

interface PipelineStatusGroup {
  readonly id: PipelineGroupId;
  readonly statuses: ApplicationUiStatus[];
}

const PIPELINE_STATUS_GROUPS: PipelineStatusGroup[] = [
  {
    id: "all",
    statuses: [],
  },
  {
    id: "review",
    statuses: [
      "Saved",
      "Preparing",
      "Needs Approval",
      "Ready",
      "Submission Uncertain",
    ],
  },
  {
    id: "active",
    statuses: ["Submitting", "Confirmed", "Interview", "Offer"],
  },
  {
    id: "closed",
    statuses: ["Rejected", "Withdrawn", "Failed"],
  },
];

const STAGE_OPTIONS: readonly ApplicationUiStatus[] = [
  "Confirmed",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];

type ApplicationUiStatusKey =
  | "saved"
  | "preparing"
  | "needsApproval"
  | "ready"
  | "submitting"
  | "submissionUncertain"
  | "confirmed"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn"
  | "failed";

const STATUS_LABEL_KEYS: Record<ApplicationUiStatus, ApplicationUiStatusKey> = {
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
};

type KanbanColumnId =
  | "savedPreparing"
  | "approvalReady"
  | "submittedConfirmed"
  | "interviewOutcome";

interface KanbanColumnDef {
  readonly id: KanbanColumnId;
  readonly statuses: readonly ApplicationUiStatus[];
}

const KANBAN_COLUMNS: readonly KanbanColumnDef[] = [
  {
    id: "savedPreparing",
    statuses: ["Saved", "Preparing"],
  },
  {
    id: "approvalReady",
    statuses: ["Needs Approval", "Ready"],
  },
  {
    id: "submittedConfirmed",
    statuses: ["Submitting", "Submission Uncertain", "Confirmed"],
  },
  {
    id: "interviewOutcome",
    statuses: ["Interview", "Offer", "Rejected", "Withdrawn", "Failed"],
  },
];

interface ReceiptVerificationResult {
  readonly appId: string;
  readonly verified: boolean;
  readonly receiptHash: string | null;
  /** How the receipt was checked; see verifySubmissionReceipt in the API. */
  readonly integrity: ReceiptIntegrity | null;
  readonly detail: string | null;
  readonly hasError: boolean;
}

type ReceiptIntegrity = "keyed" | "legacy_unkeyed" | "tampered" | "unknown_key";

interface ApplicationsWorkspaceProps {
  readonly initialPendingReplies: z.infer<typeof pendingReplySchema>[];
  readonly initialApplications: ApplicationItem[];
  readonly initialDocuments: TailoredDocumentItem[];
}

/**
 * Prints an HTML document through a hidden iframe. The sandbox allows the
 * page to call print() (same origin) and the print dialog (modals), but no
 * script inside the document can run.
 */
const printHtmlDocument = (html: string): Promise<void> =>
  new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText =
      "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;";
    frame.addEventListener("load", () => {
      frame.contentWindow?.focus();
      // print() returns when the dialog closes in Chromium; Firefox and
      // Safari return at once, so the frame is removed a little later.
      frame.contentWindow?.print();
      setTimeout(() => {
        frame.remove();
        resolve();
      }, 1000);
    });
    frame.srcdoc = html;
    document.body.append(frame);
  });

export const ApplicationsWorkspace = ({
  initialApplications,
  initialPendingReplies,
  initialDocuments,
}: ApplicationsWorkspaceProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation("dashboard");
  const [pendingReplies, setPendingReplies] = useState(initialPendingReplies);
  const [applications, setApplications] =
    useState<ApplicationItem[]>(initialApplications);
  const [documents, setDocuments] =
    useState<TailoredDocumentItem[]>(initialDocuments);
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>("all");
  const [pipelineView, setPipelineView] = useState<"table" | "board">("table");
  const [activeDocType, setActiveDocType] = useState<"resume" | "cover_letter">(
    "resume",
  );
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [selectedAppId, setSelectedAppId] = useQueryState("id", parseAsString);
  // Below lg the detail is a sheet. It shows the application named in the
  // URL (?id: picked from the list, a deep link, back/forward), not the first
  // one shown by default, until the candidate closes it.
  const isCompact = useBreakpoint("lg", "max");
  const [dismissedSheetId, setDismissedSheetId] = useState<string | null>(null);
  // A dismissal lasts while ?id stays the same: any navigation that changes
  // it (a pick, back/forward, a deep link) shows the sheet again.
  const [prevSelectedAppId, setPrevSelectedAppId] = useState(selectedAppId);
  if (selectedAppId !== prevSelectedAppId) {
    setPrevSelectedAppId(selectedAppId);
    setDismissedSheetId(null);
  }
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [confirmApp, setConfirmApp] = useState<ApplicationItem | null>(null);
  // What the employer sent back (code or message). Never invented: without
  // it the submission is recorded as unverified.
  const [confirmationEvidence, setConfirmationEvidence] = useState("");

  const openConfirm = (app: ApplicationItem) => {
    setConfirmationEvidence("");
    setConfirmApp(app);
  };
  const [isVerifyingReceipt, setIsVerifyingReceipt] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [includeAiDisclosure, setIncludeAiDisclosure] = useState(true);
  const [receiptVerification, setReceiptVerification] =
    useState<ReceiptVerificationResult | null>(null);

  const pipelineData: PipelineDatum[] = useMemo(
    () =>
      PIPELINE_STATUS_GROUPS.flatMap((group) =>
        group.id === "all"
          ? []
          : [
              {
                id: group.id,
                label: t(`nextjob.applications.workspace.groups.${group.id}`),
                count: applications.filter((a) =>
                  group.statuses.includes(a.uiStatus),
                ).length,
                fill: `var(--color-${group.id})`,
              },
            ],
      ),
    [applications, t],
  );

  const refreshApplications = async () => {
    void queryClient.invalidateQueries({
      queryKey: applicationAnalyticsQueryKey,
    });
    try {
      const res = await fetch("/api/nextjob/applications", {
        cache: "no-store",
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          applications: ApplicationItem[];
          pendingEmployerReplies: z.infer<typeof pendingReplySchema>[];
          documents: TailoredDocumentItem[];
        };
        setApplications(payload.applications);
        setPendingReplies(payload.pendingEmployerReplies);
        setDocuments(payload.documents);
        if (!selectedAppId && payload.applications[0]) {
          void setSelectedAppId(payload.applications[0].id);
        }
      }
    } catch {
      // Refresh is best-effort; the caller's error banner covers the action.
    }
    router.refresh();
  };

  const handleApproveApplication = async (app: ApplicationItem) => {
    if (isLoading) return;
    setIsLoading(true);
    setStatusBanner(null);
    setErrorBanner(null);
    const safeUrl = getSafeExternalUrl(app.sourceUrl);
    try {
      const approveRes = await fetch("/api/nextjob/applications/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: app.id }),
      });
      await refreshApplications();
      if (!approveRes.ok) {
        setErrorBanner(t("nextjob.applications.workspace.approveFailed"));
        return;
      }
      if (safeUrl) {
        window.open(safeUrl, "_blank", "noopener,noreferrer");
      }
      setStatusBanner(
        safeUrl
          ? t("nextjob.applications.workspace.approvedBanner")
          : t("nextjob.applications.workspace.approvedNoUrlBanner"),
      );
    } catch {
      setErrorBanner(t("nextjob.applications.workspace.approveNetworkError"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleBatchSettled = async (
    results: z.infer<typeof batchApprovalResultSchema>[] | null,
  ) => {
    setStatusBanner(null);
    setErrorBanner(null);
    await refreshApplications();
    if (!results) {
      setErrorBanner(t("nextjob.applications.workspace.batch.failed"));
      return;
    }
    const approved = results.filter((r) => r.status === "approved").length;
    if (approved === 0) {
      setErrorBanner(
        t("nextjob.applications.workspace.batch.noneApprovedBanner", {
          total: results.length,
        }),
      );
      return;
    }
    setStatusBanner(
      t("nextjob.applications.workspace.batch.approvedBanner", {
        approved,
        total: results.length,
      }),
    );
  };

  const handleExportDocument = async (
    documentId: string,
    format: "docx" | "pdf_html" | "json",
  ) => {
    setErrorBanner(null);
    setIsExporting(true);
    try {
      const res = await fetch("/api/nextjob/tailoring/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, format, includeAiDisclosure }),
      });
      if (!res.ok) {
        setErrorBanner(t("nextjob.applications.workspace.exportFailed"));
        return;
      }
      const data = (await res.json()) as {
        fileName: string;
        mimeType: string;
        contentEncoding?: "utf8" | "base64";
        content: string;
      };
      if (format === "pdf_html") {
        // The browser's print dialog saves a real PDF and shapes Arabic
        // correctly, which server-side PDF libraries do not.
        await printHtmlDocument(data.content);
        track("document_exported", { format, includeAiDisclosure });
        return;
      }
      const body =
        data.contentEncoding === "base64"
          ? Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0))
          : data.content;
      const blob = new Blob([body], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = data.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      track("document_exported", { format, includeAiDisclosure });
    } catch {
      setErrorBanner(t("nextjob.applications.workspace.exportFailed"));
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmSubmitted = async (
    app: ApplicationItem,
    evidence: string,
  ) => {
    if (isLoading) return;
    const confirmation = evidence.trim();
    // Already recorded as submitted (unverified): this adds the employer's
    // evidence to that submission instead of recording a new one.
    const isAddingEvidence = app.receipt !== null;
    if (isAddingEvidence && confirmation.length === 0) return;
    setIsLoading(true);
    setStatusBanner(null);
    setErrorBanner(null);
    const safeUrl = getSafeExternalUrl(app.sourceUrl);
    try {
      const submitRes = isAddingEvidence
        ? await fetch("/api/nextjob/applications/confirm-evidence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              applicationId: app.id,
              confirmationText: confirmation,
            }),
          })
        : await fetch("/api/nextjob/applications/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              applicationId: app.id,
              hasConfirmationSignal: confirmation.length > 0,
              confirmationText:
                confirmation.length > 0 ? confirmation : undefined,
              submittedUrl: safeUrl ?? undefined,
            }),
          });
      await refreshApplications();
      if (!submitRes.ok) {
        setErrorBanner(t("nextjob.applications.workspace.submitFailed"));
        return;
      }
      setConfirmApp(null);
      setStatusBanner(
        confirmation.length > 0
          ? t("nextjob.applications.workspace.submittedBanner")
          : t("nextjob.applications.workspace.submittedUnverifiedBanner"),
      );
    } catch {
      setErrorBanner(t("nextjob.applications.workspace.submitNetworkError"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyReceipt = async (app: ApplicationItem) => {
    if (isVerifyingReceipt) return;
    setIsVerifyingReceipt(true);
    try {
      const res = await fetch("/api/nextjob/applications/verify-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: app.id }),
      });
      if (!res.ok) {
        setReceiptVerification({
          appId: app.id,
          verified: false,
          receiptHash: null,
          integrity: null,
          detail: null,
          hasError: true,
        });
        return;
      }
      const data = (await res.json()) as {
        verified: boolean;
        integrity?: ReceiptIntegrity;
        receiptHash?: string;
        reason?: string;
      };
      track("receipt_verified", { valid: data.verified });
      setReceiptVerification({
        appId: app.id,
        verified: data.verified,
        receiptHash: data.receiptHash ?? null,
        integrity: data.integrity ?? null,
        detail: data.reason ?? null,
        hasError: false,
      });
    } catch {
      setReceiptVerification({
        appId: app.id,
        verified: false,
        receiptHash: null,
        integrity: null,
        detail: null,
        hasError: true,
      });
    } finally {
      setIsVerifyingReceipt(false);
    }
  };

  const handleTransitionStatus = async (
    applicationId: string,
    targetStatus: ApplicationUiStatus,
    reason?: string,
  ) => {
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/nextjob/applications/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId,
          targetUiStatus: targetStatus,
          reason: reason ?? `Status changed to ${targetStatus}`,
        }),
      });
      if (res.ok) {
        await refreshApplications();
      } else {
        setErrorBanner(t("nextjob.applications.workspace.transitionFailed"));
      }
    } catch {
      setErrorBanner(
        t("nextjob.applications.workspace.transitionNetworkError"),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateCoverLetter = async (
    app: ApplicationItem,
    language: "en" | "ar" | "es",
  ) => {
    if (isGeneratingCover) return;
    setIsGeneratingCover(true);
    setErrorBanner(null);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/nextjob/tailoring/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: app.jobId,
          language,
          includeCoverLetter: true,
          documentType: "cover_letter",
        }),
      });
      if (!res.ok) {
        setErrorBanner(t("nextjob.applications.workspace.coverLetterFailed"));
        return;
      }
      await refreshApplications();
      setActiveDocType("cover_letter");
      setStatusBanner(t("nextjob.applications.workspace.coverLetterGenerated"));
    } catch {
      setErrorBanner(t("nextjob.applications.workspace.coverLetterFailed"));
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleUpdateStatement = async (
    documentId: string,
    statementId: string,
    action: "accept" | "edit" | "reject",
    editedText?: string,
  ) => {
    if (action === "edit" && !editedText?.trim()) return;
    if (isLoading) return;
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/nextjob/tailoring/statement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          statementId,
          action,
          editedText: action === "edit" ? editedText?.trim() : undefined,
        }),
      });
      if (res.ok) {
        // Server returns the full updated document — patch it in place
        // instead of blocking on a full applications refresh.
        const updated = (await res.json()) as TailoredDocumentItem;
        setDocuments((prev) =>
          prev.map((doc) => (doc.id === updated.id ? updated : doc)),
        );
        // Statement edits recompute the payload hash and may invalidate an
        // approval binding; reconcile the applications list in background.
        void refreshApplications();
      } else {
        setErrorBanner(t("nextjob.applications.workspace.bulletSaveFailed"));
      }
    } catch {
      setErrorBanner(
        t("nextjob.applications.workspace.bulletSaveNetworkError"),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const filteredApplications = useMemo(
    () =>
      applications.filter((app) => {
        if (activeGroupFilter === "all") return true;
        const group = PIPELINE_STATUS_GROUPS.find(
          (g) => g.id === activeGroupFilter,
        );
        return group ? group.statuses.includes(app.uiStatus) : true;
      }),
    [applications, activeGroupFilter],
  );

  const selectedApp =
    filteredApplications.find((a) => a.id === selectedAppId) ??
    filteredApplications[0] ??
    null;

  const isDetailSheetOpen =
    isCompact &&
    selectedApp !== null &&
    selectedApp.id === selectedAppId &&
    selectedApp.id !== dismissedSheetId;

  const isDeepLinkFilteredOut =
    selectedAppId !== null &&
    applications.some((a) => a.id === selectedAppId) &&
    selectedApp?.id !== selectedAppId;

  const safeSelectedSourceUrl = selectedApp
    ? getSafeExternalUrl(selectedApp.sourceUrl)
    : null;

  const resumeDoc = selectedApp?.tailoredDocumentId
    ? (documents.find((d) => d.id === selectedApp.tailoredDocumentId) ?? null)
    : null;

  const coverLetterDoc = selectedApp
    ? (documents.find(
        (d) =>
          d.jobId === selectedApp.jobId &&
          d.documentType === "cover_letter" &&
          (!resumeDoc || d.language === resumeDoc.language),
      ) ?? null)
    : null;

  const selectedDoc =
    activeDocType === "cover_letter" && coverLetterDoc
      ? coverLetterDoc
      : resumeDoc;

  // Deduped: AI-extracted lists can repeat values, which would produce
  // duplicate React keys on the keyword badges below.
  const matchedKeywords = [...new Set(selectedDoc?.matchedKeywords ?? [])];
  const missingKeywords = [...new Set(selectedDoc?.missingKeywords ?? [])];
  const totalKeywords = matchedKeywords.length + missingKeywords.length;
  const keywordCoveragePercent =
    totalKeywords > 0
      ? Math.round((matchedKeywords.length / totalKeywords) * 100)
      : selectedDoc && selectedDoc.sourceClaimIds.length > 0
        ? 100
        : 0;

  const isSelectedReadOnly = selectedApp
    ? POST_SUBMISSION_READONLY_STATUSES.has(selectedApp.uiStatus)
    : false;

  const activeReceiptVerification =
    receiptVerification && receiptVerification.appId === selectedApp?.id
      ? receiptVerification
      : null;

  const handleSelectApplication = useCallback(
    (appId: string) => {
      void setSelectedAppId(appId);
      // Picking the same application again reopens its sheet.
      setDismissedSheetId(null);
      const nextApp = applications.find((a) => a.id === appId);
      const nextResume = nextApp?.tailoredDocumentId
        ? documents.find((d) => d.id === nextApp.tailoredDocumentId)
        : undefined;
      const hasCover = nextApp
        ? documents.some(
            (d) =>
              d.jobId === nextApp.jobId &&
              d.documentType === "cover_letter" &&
              (!nextResume || d.language === nextResume.language),
          )
        : false;
      if (!hasCover) {
        setActiveDocType("resume");
      }
    },
    [applications, documents, setSelectedAppId],
  );

  const tableColumns = useMemo<ColumnDef<DataTableFeatures, ApplicationItem>[]>(
    () => [
      {
        id: "role",
        header: t("nextjob.applications.workspace.applicationColumn"),
        cell: ({ row }) => {
          const app = row.original;
          const isSelected = selectedApp?.id === app.id;
          return (
            <button
              type="button"
              onClick={() => handleSelectApplication(app.id)}
              aria-label={t("nextjob.applications.workspace.selectAppAria", {
                role: app.roleTitle,
                company: app.company,
              })}
              aria-current={isSelected ? "true" : undefined}
              data-application-id={app.id}
              className={cn(
                "w-full cursor-pointer text-start",
                isSelected && "font-semibold",
              )}
            >
              <div className="text-foreground truncate text-xs font-medium">
                {app.roleTitle}
              </div>
              <div className="text-muted-foreground truncate text-xs">
                {app.company}
              </div>
            </button>
          );
        },
      },
      {
        id: "status",
        header: t("nextjob.applications.workspace.statusColumn"),
        cell: ({ row }) => {
          const app = row.original;
          return (
            <Badge variant={getStatusBadgeVariant(app.uiStatus)}>
              {t(
                `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[app.uiStatus]}`,
              )}
            </Badge>
          );
        },
      },
    ],
    [selectedApp?.id, t, handleSelectApplication],
  );

  const table = useTable({
    features,
    data: filteredApplications,
    columns: tableColumns,
  });

  /**
   * The selected application's detail: beside the list on large screens, in a
   * bottom sheet below lg so selecting a row shows it at once (focus moves
   * into the sheet and back to the row on close).
   */
  const renderDetailCard = (placement: "inline" | "sheet") =>
    selectedApp ? (
      <Card
        className={cn(
          "relative overflow-hidden",
          placement === "inline" && "max-lg:hidden",
          placement === "inline" && pipelineView === "table" && "lg:col-span-7",
          placement === "sheet" && "rounded-none border-0 shadow-none",
          selectedApp.uiStatus === "Needs Approval" && "ring-primary/20 ring-1",
        )}
      >
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle as="h2" className="text-xl">
                {selectedApp.roleTitle}
              </CardTitle>
              <Badge variant={getStatusBadgeVariant(selectedApp.uiStatus)}>
                {t(
                  `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[selectedApp.uiStatus]}`,
                )}
              </Badge>
            </div>
            <CardDescription>{selectedApp.company}</CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedApp.uiStatus === "Needs Approval" && (
              <Button
                size="sm"
                disabled={isLoading}
                onClick={() => void handleApproveApplication(selectedApp)}
              >
                {isLoading ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Icons.CheckCircle2 data-icon="inline-start" />
                )}
                <span>
                  {isLoading
                    ? t("nextjob.applications.workspace.approving")
                    : safeSelectedSourceUrl
                      ? t("nextjob.applications.workspace.approveAndOpen")
                      : t("nextjob.applications.workspace.approve")}
                </span>
              </Button>
            )}

            {selectedApp.uiStatus === "Ready" && (
              <Button
                size="sm"
                disabled={isLoading}
                onClick={() => openConfirm(selectedApp)}
              >
                {isLoading ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Icons.Send data-icon="inline-start" />
                )}
                <span>
                  {isLoading
                    ? t("nextjob.applications.workspace.confirming")
                    : t("nextjob.applications.workspace.confirmSubmitted")}
                </span>
              </Button>
            )}

            {selectedDoc && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isExporting}
                      aria-busy={isExporting}
                    />
                  }
                >
                  {isExporting ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Icons.Download data-icon="inline-start" />
                  )}
                  <span>{t("nextjob.applications.workspace.exportLabel")}</span>
                  <Icons.ChevronDown data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuCheckboxItem
                      checked={includeAiDisclosure}
                      onCheckedChange={(checked) =>
                        setIncludeAiDisclosure(checked)
                      }
                    >
                      <span>
                        {t("nextjob.applications.workspace.aiDisclosureToggle")}
                      </span>
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuItem
                      onClick={() =>
                        void handleExportDocument(selectedDoc.id, "docx")
                      }
                    >
                      <Icons.FileText data-icon="inline-start" />
                      <span>
                        {t("nextjob.applications.workspace.exportDocx")}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        void handleExportDocument(selectedDoc.id, "pdf_html")
                      }
                    >
                      <Icons.FileText data-icon="inline-start" />
                      <span>
                        {t("nextjob.applications.workspace.exportPdf")}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        void handleExportDocument(selectedDoc.id, "json")
                      }
                    >
                      <Icons.Code data-icon="inline-start" />
                      <span>
                        {t("nextjob.applications.workspace.exportJson")}
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {safeSelectedSourceUrl && (
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={
                  <a
                    href={safeSelectedSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("nextjob.applications.workspace.jobPosting")} (${t("nextjob.applications.workspace.opensInNewTab")})`}
                  />
                }
              >
                <span>{t("nextjob.applications.workspace.jobPosting")}</span>
                <Icons.ArrowUpRight data-icon="inline-end" />
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-6 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <span
              id="application-stage-label"
              className="text-muted-foreground text-xs font-medium"
            >
              {t("nextjob.applications.workspace.stageLabel")}
            </span>
            <ToggleGroup
              aria-labelledby="application-stage-label"
              variant="outline"
              size="sm"
              multiple={false}
              value={[selectedApp.uiStatus]}
              onValueChange={(values) => {
                const next = STAGE_OPTIONS.find((s) => s === values[0]);
                if (!next || next === selectedApp.uiStatus) return;
                // Confirmed needs the employer's evidence unless the
                // receipt already has it (moving back from a later stage).
                if (
                  next === "Confirmed" &&
                  selectedApp.receipt?.verificationStatus !==
                    "SUBMITTED_VERIFIED"
                ) {
                  openConfirm(selectedApp);
                  return;
                }
                void handleTransitionStatus(
                  selectedApp.id,
                  next,
                  `User changed stage to ${next}`,
                );
              }}
            >
              {STAGE_OPTIONS.map((stage) => {
                const canTransitionToConfirmed =
                  selectedApp.uiStatus === "Ready" ||
                  selectedApp.uiStatus === "Submission Uncertain" ||
                  selectedApp.receipt !== null;
                const isStageDisabled =
                  isLoading ||
                  selectedApp.uiStatus === stage ||
                  (stage === "Confirmed" && !canTransitionToConfirmed);
                return (
                  <ToggleGroupItem
                    key={stage}
                    value={stage}
                    disabled={isStageDisabled}
                  >
                    {t(
                      `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[stage]}`,
                    )}
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </div>

          <ApplicationReplies
            key={selectedApp.id}
            application={selectedApp}
            pending={pendingReplies}
            onSaved={(updated, claimedId) => {
              if (claimedId)
                setPendingReplies((items) =>
                  items.filter((item) => item.id !== claimedId),
                );
              setApplications((existing) =>
                existing.map((app) => (app.id === updated.id ? updated : app)),
              );
              void queryClient.invalidateQueries({
                queryKey: applicationAnalyticsQueryKey,
              });
              router.refresh();
            }}
          />

          {selectedApp.uiStatus === "Submission Uncertain" &&
            selectedApp.uncertaintyReason && (
              <Alert variant="destructive" role="alert">
                <Icons.AlertTriangle />
                <AlertDescription>
                  {selectedApp.uncertaintyReason}
                </AlertDescription>
              </Alert>
            )}

          {selectedApp.receipt && (
            <div className="flex flex-wrap items-center gap-2">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge
                      variant="outline"
                      dir="ltr"
                      className="cursor-help font-mono text-xs"
                    />
                  }
                >
                  SHA-256: {selectedApp.receipt.receiptHash.slice(0, 16)}…
                </TooltipTrigger>
                <TooltipContent className="max-w-xs font-mono text-xs break-all">
                  {t("nextjob.applications.workspace.receiptTooltipLabel")}:{" "}
                  {selectedApp.receipt.receiptHash}
                </TooltipContent>
              </Tooltip>

              <ReceiptHashCopy hash={selectedApp.receipt.receiptHash} />

              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={isVerifyingReceipt}
                onClick={() => void handleVerifyReceipt(selectedApp)}
              >
                {isVerifyingReceipt ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Icons.ShieldCheck data-icon="inline-start" />
                )}
                <span>
                  {isVerifyingReceipt
                    ? t("nextjob.applications.workspace.verifyingReceipt")
                    : t("nextjob.applications.workspace.verifyReceipt")}
                </span>
              </Button>

              {activeReceiptVerification && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-2"
                >
                  {activeReceiptVerification.verified && (
                    <>
                      <Badge variant="success" className="text-xs">
                        <Icons.BadgeCheck data-icon="inline-start" />
                        <span>
                          {t("nextjob.applications.workspace.receiptValid")}
                        </span>
                      </Badge>
                      {activeReceiptVerification.receiptHash && (
                        <span className="text-muted-foreground font-mono text-xs break-all">
                          {t("nextjob.applications.workspace.receiptHashLabel")}
                          :{" "}
                          <bdi dir="ltr">
                            {activeReceiptVerification.receiptHash}
                          </bdi>
                        </span>
                      )}
                      {activeReceiptVerification.integrity ===
                        "legacy_unkeyed" && (
                        <span className="text-muted-foreground text-xs">
                          {t("nextjob.applications.workspace.receiptLegacy")}
                        </span>
                      )}
                    </>
                  )}

                  {!activeReceiptVerification.verified &&
                    !activeReceiptVerification.hasError &&
                    activeReceiptVerification.integrity ===
                      "legacy_unkeyed" && (
                      <>
                        <Badge variant="outline" className="text-xs">
                          <Icons.AlertCircle data-icon="inline-start" />
                          <span>
                            {t(
                              "nextjob.applications.workspace.receiptUnproven",
                            )}
                          </span>
                        </Badge>
                        <span className="text-muted-foreground text-xs">
                          {t(
                            "nextjob.applications.workspace.receiptLegacyUnproven",
                          )}
                        </span>
                      </>
                    )}

                  {!activeReceiptVerification.verified &&
                    !activeReceiptVerification.hasError &&
                    activeReceiptVerification.integrity !==
                      "legacy_unkeyed" && (
                      <>
                        <Badge variant="destructive" className="text-xs">
                          <Icons.AlertCircle data-icon="inline-start" />
                          <span>
                            {t("nextjob.applications.workspace.receiptInvalid")}
                          </span>
                        </Badge>
                        {activeReceiptVerification.integrity ===
                          "unknown_key" && (
                          <span className="text-muted-foreground text-xs">
                            {t(
                              "nextjob.applications.workspace.receiptUnknownKey",
                            )}
                          </span>
                        )}
                        {activeReceiptVerification.detail && (
                          <span className="text-muted-foreground text-xs">
                            {activeReceiptVerification.detail}
                          </span>
                        )}
                      </>
                    )}

                  {activeReceiptVerification.hasError && (
                    <span className="text-destructive text-xs">
                      {t("nextjob.applications.workspace.receiptVerifyFailed")}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {selectedDoc && (
            <>
              <Separator />

              {/* Document Studio Header: Resume vs Cover Letter + Keyword Coverage */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Tabs
                    value={
                      activeDocType === "cover_letter" && coverLetterDoc
                        ? "cover_letter"
                        : "resume"
                    }
                    onValueChange={(value) => {
                      if (value === "cover_letter" && coverLetterDoc) {
                        setActiveDocType("cover_letter");
                      } else {
                        setActiveDocType("resume");
                      }
                    }}
                  >
                    <TabsList>
                      <TabsTrigger value="resume" className="text-xs">
                        {t("nextjob.applications.workspace.resumeDocTab")}
                      </TabsTrigger>
                      <TabsTrigger
                        value="cover_letter"
                        disabled={!coverLetterDoc}
                        className="text-xs"
                      >
                        {t("nextjob.applications.workspace.coverLetterDocTab")}
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={isGeneratingCover || isSelectedReadOnly}
                    onClick={() =>
                      void handleGenerateCoverLetter(
                        selectedApp,
                        selectedDoc.language,
                      )
                    }
                  >
                    {isGeneratingCover ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Icons.Sparkles data-icon="inline-start" />
                    )}
                    <span>
                      {isGeneratingCover
                        ? t(
                            "nextjob.applications.workspace.generatingCoverLetter",
                          )
                        : t(
                            "nextjob.applications.workspace.generateCoverLetter",
                          )}
                    </span>
                  </Button>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium">
                      {t("nextjob.applications.workspace.keywordCoverageTitle")}
                    </span>
                    <div className="flex items-center gap-2">
                      <Badge variant="success" className="tabular-nums">
                        {t(
                          "nextjob.applications.workspace.verifiedClaimsBadge",
                          { count: selectedDoc.sourceClaimIds.length },
                        )}
                      </Badge>
                      <span className="font-mono text-xs tabular-nums">
                        {keywordCoveragePercent}%
                      </span>
                    </div>
                  </div>
                  <Progress
                    value={keywordCoveragePercent}
                    aria-label={t(
                      "nextjob.applications.workspace.keywordCoverageTitle",
                    )}
                  />
                  {(matchedKeywords.length > 0 ||
                    missingKeywords.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {matchedKeywords.length > 0 && (
                        <span className="text-muted-foreground text-xs">
                          {t(
                            "nextjob.applications.workspace.matchedKeywordsLabel",
                          )}
                          :
                        </span>
                      )}
                      {matchedKeywords.slice(0, 6).map((kw) => (
                        <Badge key={kw} variant="secondary" className="text-xs">
                          {kw}
                        </Badge>
                      ))}
                      {missingKeywords.length > 0 && (
                        <>
                          <span className="text-muted-foreground ms-1 text-xs">
                            {t(
                              "nextjob.applications.workspace.missingKeywordsLabel",
                            )}
                            :
                          </span>
                          {missingKeywords.slice(0, 4).map((kw) => (
                            <Badge
                              key={kw}
                              variant="outline"
                              className="text-xs"
                            >
                              {kw}
                            </Badge>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <VisualDiffViewer
                documentId={selectedDoc.id}
                documentType={selectedDoc.documentType ?? "resume"}
                targetRole={selectedDoc.targetRole}
                targetCompany={selectedDoc.targetCompany}
                coverLetter={selectedDoc.coverLetter}
                verifiedClaimCount={selectedDoc.sourceClaimIds.length}
                statements={selectedDoc.statements.map((s) => ({
                  id: s.id,
                  originalText: s.originalText,
                  proposedText: s.proposedText,
                  status: s.status,
                  sourceClaimIds: s.sourceClaimIds,
                  explanation: s.relevanceReason,
                  keywordsAdded: s.keywordsAdded,
                }))}
                onEditStatement={(stmtId, text) => {
                  void handleUpdateStatement(
                    selectedDoc.id,
                    stmtId,
                    "edit",
                    text,
                  );
                }}
                onRejectStatement={(stmtId) => {
                  void handleUpdateStatement(selectedDoc.id, stmtId, "reject");
                }}
                onAcceptStatement={(stmtId) => {
                  void handleUpdateStatement(selectedDoc.id, stmtId, "accept");
                }}
                isReadOnly={isSelectedReadOnly}
                isSavingStatement={isLoading}
              />
            </>
          )}
        </CardContent>
      </Card>
    ) : null;

  return (
    <div className="flex w-full flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <DashboardHeaderTitle>
              {t("nextjob.applications.workspace.title")}
            </DashboardHeaderTitle>
            <Badge variant="secondary" className="tabular-nums">
              {applications.length}
            </Badge>
          </div>
          <DashboardHeaderDescription>
            {t("nextjob.applications.workspace.subtitle")}
          </DashboardHeaderDescription>
        </div>

        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={<TurboLink href={pathsConfig.dashboard.user.jobs} />}
        >
          <Icons.Plus data-icon="inline-start" />
          <span>{t("nextjob.applications.workspace.findJobs")}</span>
        </Button>
      </DashboardHeader>

      <RemindersStrip />

      {errorBanner && (
        <InlineNotice
          tone="error"
          message={errorBanner}
          onDismiss={() => setErrorBanner(null)}
          dismissLabel={t("nextjob.applications.workspace.dismissError")}
        />
      )}

      {statusBanner && (
        <InlineNotice
          tone="success"
          message={statusBanner}
          onDismiss={() => setStatusBanner(null)}
          dismissLabel={t("nextjob.applications.workspace.dismiss")}
        />
      )}

      <BatchApproval
        applications={applications}
        documents={documents}
        onSettled={handleBatchSettled}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          aria-label={t("nextjob.applications.workspace.filterGroupAria")}
          variant="outline"
          size="sm"
          multiple={false}
          value={[activeGroupFilter]}
          onValueChange={(values) => {
            const next = values[0];
            if (next) setActiveGroupFilter(next);
          }}
        >
          {PIPELINE_STATUS_GROUPS.map((group) => {
            const count =
              group.id === "all"
                ? applications.length
                : applications.filter((a) =>
                    group.statuses.includes(a.uiStatus),
                  ).length;
            return (
              <ToggleGroupItem
                key={group.id}
                value={group.id}
                className="gap-1.5 text-xs"
              >
                <span>
                  {t(`nextjob.applications.workspace.groups.${group.id}`)}
                </span>
                <span className="font-mono text-xs tabular-nums opacity-75">
                  {count}
                </span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>

        <ToggleGroup
          aria-label={t("nextjob.applications.workspace.layoutAria")}
          variant="outline"
          size="sm"
          multiple={false}
          value={[pipelineView]}
          onValueChange={(values) => {
            const next = values[0];
            if (next === "table" || next === "board") {
              setPipelineView(next);
            }
          }}
        >
          <ToggleGroupItem value="table" className="text-xs">
            <Icons.ChartNoAxesGantt data-icon="inline-start" />
            <span>{t("nextjob.applications.workspace.tableView")}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="board" className="text-xs">
            <Icons.Menu data-icon="inline-start" />
            <span>{t("nextjob.applications.workspace.boardView")}</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {isDeepLinkFilteredOut && (
        <Alert variant="primary" role="status">
          <Icons.Info />
          <AlertDescription className="flex w-full flex-wrap items-center justify-between gap-3">
            <span>{t("nextjob.applications.workspace.deepLinkHidden")}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveGroupFilter("all")}
            >
              {t("nextjob.applications.workspace.deepLinkShowAll")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {applications.length === 0 ? (
        <Empty className="py-16">
          <EmptyHeader>
            <EmptyMedia>
              <ReceiptEmpty size={96} />
            </EmptyMedia>
            <EmptyTitle>
              {t("nextjob.applications.workspace.noAppsTitle")}
            </EmptyTitle>
            <EmptyDescription>
              {t("nextjob.applications.workspace.noAppsDesc")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              size="sm"
              nativeButton={false}
              render={<TurboLink href={pathsConfig.dashboard.user.jobs} />}
            >
              <Icons.Search data-icon="inline-start" />
              <span>{t("nextjob.applications.workspace.exploreJobs")}</span>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div
          className={
            pipelineView === "board"
              ? "flex flex-col gap-5"
              : "grid grid-cols-1 gap-5 lg:grid-cols-12"
          }
        >
          {/* Pipeline View: Kanban Board or DataTable */}
          {pipelineView === "board" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {KANBAN_COLUMNS.map((column) => {
                const colApps = filteredApplications.filter((a) =>
                  column.statuses.includes(a.uiStatus),
                );
                return (
                  <Card key={column.id} className="bg-muted/25">
                    <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                      <CardTitle className="text-xs font-semibold">
                        {t(
                          `nextjob.applications.workspace.kanban.${column.id}`,
                        )}
                      </CardTitle>
                      <Badge variant="secondary" className="tabular-nums">
                        {colApps.length}
                      </Badge>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2">
                      {colApps.length === 0 ? (
                        <p className="text-muted-foreground py-3 text-center text-xs">
                          {t("nextjob.applications.workspace.emptyColumn")}
                        </p>
                      ) : (
                        colApps.map((app) => {
                          const isSelected = selectedApp?.id === app.id;
                          return (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => handleSelectApplication(app.id)}
                              aria-label={t(
                                "nextjob.applications.workspace.selectAppAria",
                                { role: app.roleTitle, company: app.company },
                              )}
                              aria-current={isSelected ? "true" : undefined}
                              data-application-id={app.id}
                              className={cn(
                                "bg-card hover:border-primary/50 flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border p-3 text-start transition-colors",
                                isSelected
                                  ? "border-primary ring-primary/20 ring-1"
                                  : "border-border",
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="line-clamp-2 text-xs font-medium">
                                  {app.roleTitle}
                                </span>
                                <Badge
                                  variant={getStatusBadgeVariant(app.uiStatus)}
                                  className="shrink-0 text-xs"
                                >
                                  {t(
                                    `nextjob.applications.workspace.statuses.${STATUS_LABEL_KEYS[app.uiStatus]}`,
                                  )}
                                </Badge>
                              </div>
                              <span className="text-muted-foreground truncate text-xs">
                                {app.company}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="lg:col-span-5">
              {filteredApplications.length === 0 ? (
                <Empty className="py-12">
                  <EmptyHeader>
                    <EmptyTitle>
                      {t("nextjob.applications.workspace.noFilteredTitle")}
                    </EmptyTitle>
                    <EmptyDescription>
                      {t("nextjob.applications.workspace.noFilteredDesc")}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <DataTable table={table} showPagination={false} />
              )}
            </div>
          )}

          {/* Right Column / Detail Studio & Diff Inspector. Below lg the
              detail opens in a sheet instead (see the end of this view). */}
          {isCompact ? null : selectedApp ? (
            renderDetailCard("inline")
          ) : (
            <Card
              className={cn(
                "flex min-h-[260px] items-center justify-center max-lg:hidden",
                pipelineView === "table" && "lg:col-span-7",
              )}
            >
              <Empty className="border-0 py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Icons.FileText />
                  </EmptyMedia>
                  <EmptyTitle>
                    {t("nextjob.applications.workspace.noSelectionTitle")}
                  </EmptyTitle>
                  <EmptyDescription>
                    {t("nextjob.applications.workspace.noSelectionDesc")}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </Card>
          )}
        </div>
      )}

      {applications.length > 0 ? (
        // Analytics follow the list in visual, DOM and reading order.
        <InsightsDisclosure
          showLabel={t("nextjob.insights.show")}
          hideLabel={t("nextjob.insights.hide")}
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <PipelineChart data={pipelineData} />
            <PipelineAnalyticsCard />
          </div>
        </InsightsDisclosure>
      ) : null}

      <Sheet
        open={isDetailSheetOpen}
        onOpenChange={(open) => {
          if (!open && selectedApp) setDismissedSheetId(selectedApp.id);
        }}
      >
        {/* Named by the role and company; the card inside has the visible
            heading, so the sheet adds no second one. */}
        <SheetContent
          side="bottom"
          className="max-h-[90dvh] overflow-y-auto p-0"
          aria-label={
            selectedApp
              ? [selectedApp.roleTitle, selectedApp.company].join(" · ")
              : undefined
          }
          // Opened from code, not a trigger: return focus to the row picked.
          finalFocus={() =>
            selectedApp
              ? document.querySelector<HTMLElement>(
                  `[data-application-id="${CSS.escape(selectedApp.id)}"]`,
                )
              : null
          }
        >
          {renderDetailCard("sheet")}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(confirmApp)}
        onOpenChange={(open) => {
          if (!open && !isLoading) setConfirmApp(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("nextjob.applications.workspace.confirmDialogTitle")}
            </DialogTitle>
            {confirmApp && (
              <DialogDescription>
                {t("nextjob.applications.workspace.confirmDialogDescription", {
                  role: confirmApp.roleTitle,
                  company: confirmApp.company,
                })}
              </DialogDescription>
            )}
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="submission-confirmation">
              {t("nextjob.applications.workspace.confirmEvidenceLabel")}
            </FieldLabel>
            <Textarea
              id="submission-confirmation"
              value={confirmationEvidence}
              maxLength={2000}
              rows={3}
              disabled={isLoading}
              onChange={(event) => setConfirmationEvidence(event.target.value)}
            />
            <FieldDescription>
              {confirmApp?.receipt
                ? t(
                    "nextjob.applications.workspace.confirmEvidenceRequiredHint",
                  )
                : t("nextjob.applications.workspace.confirmEvidenceHint")}
            </FieldDescription>
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLoading}
              onClick={() => setConfirmApp(null)}
            >
              {t("nextjob.applications.workspace.cancel")}
            </Button>
            <Button
              type="button"
              disabled={
                isLoading ||
                !confirmApp ||
                (confirmApp.receipt !== null &&
                  confirmationEvidence.trim().length === 0)
              }
              onClick={() => {
                if (confirmApp) {
                  void handleConfirmSubmitted(confirmApp, confirmationEvidence);
                }
              }}
            >
              {isLoading && <Spinner data-icon="inline-start" />}
              <span>
                {isLoading
                  ? t("nextjob.applications.workspace.confirming")
                  : t("nextjob.applications.workspace.confirmSubmitted")}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export const ApplicationsWorkspaceSkeleton = () => {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-8 w-32" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Skeleton className="h-[420px] w-full rounded-xl lg:col-span-2" />
        <Skeleton className="h-[420px] w-full rounded-xl lg:col-span-3" />
      </div>
    </div>
  );
};
