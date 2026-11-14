"use client";

import { useTable } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryState } from "nuqs";
import { useMemo, useState } from "react";

import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { BorderBeam } from "@workspace/ui-web/border-beam";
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
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Icons } from "@workspace/ui-web/icons";
import { Separator } from "@workspace/ui-web/separator";
import { Spinner } from "@workspace/ui-web/spinner";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

import { pathsConfig } from "~/config/paths";
import {
  DashboardHeader,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { TurboLink } from "~/modules/common/turbo-link";

import { getSafeExternalUrl } from "./safe-url";
import { VisualDiffViewer } from "./visual-diff-viewer";

import type { ColumnDef } from "@tanstack/react-table";
import type {
  applicationItemSchema,
  applicationUiStatusSchema,
  tailoredDocumentItemSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type ApplicationItem = z.infer<typeof applicationItemSchema>;
type TailoredDocumentItem = z.infer<typeof tailoredDocumentItemSchema>;
type ApplicationUiStatus = z.infer<typeof applicationUiStatusSchema>;

function getStatusBadgeVariant(status: ApplicationUiStatus) {
  if (status === "Confirmed" || status === "Offer") return "success";
  if (status === "Rejected") return "destructive";
  if (
    status === "Needs Approval" ||
    status === "Preparing" ||
    status === "Interview" ||
    status === "Ready"
  ) {
    return "secondary";
  }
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

type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface PipelineStatusGroup {
  readonly id: string;
  readonly labels: Record<SupportedLocale, string>;
  readonly statuses: ApplicationUiStatus[];
}

const PIPELINE_STATUS_GROUPS: PipelineStatusGroup[] = [
  {
    id: "all",
    labels: { en: "All", ar: "الكل", es: "Todas" },
    statuses: [],
  },
  {
    id: "review",
    labels: {
      en: "Needs Review",
      ar: "بانتظار المراجعة",
      es: "Por revisar",
    },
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
    labels: { en: "Active", ar: "نشطة", es: "Activas" },
    statuses: ["Submitting", "Confirmed", "Interview", "Offer"],
  },
  {
    id: "closed",
    labels: { en: "Closed", ar: "مغلقة", es: "Cerradas" },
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

const STATUS_LABELS: Record<
  ApplicationUiStatus,
  Record<SupportedLocale, string>
> = {
  Saved: { en: "Saved", ar: "محفوظ", es: "Guardada" },
  Preparing: { en: "Preparing", ar: "قيد التجهيز", es: "Preparando" },
  "Needs Approval": {
    en: "Needs Approval",
    ar: "بانتظار الاعتماد",
    es: "Requiere aprobación",
  },
  Ready: { en: "Ready", ar: "جاهز للتقديم", es: "Lista" },
  Submitting: { en: "Submitting", ar: "جارٍ الإرسال", es: "Enviando" },
  "Submission Uncertain": {
    en: "Submission Uncertain",
    ar: "إرسال غير مؤكد",
    es: "Envío incierto",
  },
  Confirmed: { en: "Confirmed", ar: "مؤكد", es: "Confirmada" },
  Interview: { en: "Interview", ar: "مقابلة", es: "Entrevista" },
  Offer: { en: "Offer", ar: "عرض عمل", es: "Oferta" },
  Rejected: { en: "Rejected", ar: "مرفوض", es: "Rechazada" },
  Withdrawn: { en: "Withdrawn", ar: "منسحب", es: "Retirada" },
  Failed: { en: "Failed", ar: "فشل", es: "Fallida" },
};

interface ApplicationsCopy {
  readonly title: string;
  readonly findJobs: string;
  readonly applicationColumn: string;
  readonly statusColumn: string;
  readonly selectAppAria: (role: string, company: string) => string;
  readonly dismissError: string;
  readonly dismiss: string;
  readonly noAppsTitle: string;
  readonly noAppsDesc: string;
  readonly exploreJobs: string;
  readonly noFilteredTitle: string;
  readonly noFilteredDesc: string;
  readonly noSelectionTitle: string;
  readonly noSelectionDesc: string;
  readonly approveAndOpen: string;
  readonly approve: string;
  readonly approving: string;
  readonly confirmSubmitted: string;
  readonly confirming: string;
  readonly confirmDialogTitle: string;
  readonly confirmDialogDescription: (role: string, company: string) => string;
  readonly cancel: string;
  readonly jobPosting: string;
  readonly opensInNewTab: string;
  readonly stageLabel: string;
  readonly approveFailed: string;
  readonly approveNetworkError: string;
  readonly approvedBanner: string;
  readonly approvedNoUrlBanner: string;
  readonly submitFailed: string;
  readonly submitNetworkError: string;
  readonly submittedBanner: string;
  readonly transitionFailed: string;
  readonly transitionNetworkError: string;
  readonly bulletSaveFailed: string;
  readonly bulletSaveNetworkError: string;
  readonly coverLetterTitle: string;
  readonly exportFailed: string;
  readonly exportDocx: string;
  readonly exportPdf: string;
  readonly exportJson: string;
}

const APPLICATIONS_COPY: Record<SupportedLocale, ApplicationsCopy> = {
  en: {
    title: "Applications",
    findJobs: "Find Jobs",
    applicationColumn: "Application",
    statusColumn: "Status",
    selectAppAria: (role, company) =>
      `Select application for ${role} at ${company}`,
    dismissError: "Dismiss error",
    dismiss: "Dismiss",
    noAppsTitle: "No applications yet",
    noAppsDesc:
      "Discover a matched role and prepare your first evidence-grounded application.",
    exploreJobs: "Explore Jobs",
    noFilteredTitle: "No matching applications",
    noFilteredDesc: "Switch filter tabs above to view other stages.",
    noSelectionTitle: "No application selected",
    noSelectionDesc:
      "Choose an application row to inspect tailored bullets and submit.",
    approveAndOpen: "Approve & Open",
    approve: "Approve",
    approving: "Approving...",
    confirmSubmitted: "Confirm Submitted",
    confirming: "Confirming...",
    confirmDialogTitle: "Confirm submission",
    confirmDialogDescription: (role, company) =>
      `Confirm that you submitted your application for ${role} at ${company}. This records a submission receipt.`,
    cancel: "Cancel",
    jobPosting: "Job Posting",
    opensInNewTab: "opens in new tab",
    stageLabel: "Stage:",
    approveFailed: "Could not approve application.",
    approveNetworkError: "Network error while approving application.",
    approvedBanner:
      "Application approved. Complete submission in the job tab, then click Confirm Submitted.",
    approvedNoUrlBanner:
      "Application approved and marked Ready. Click Confirm Submitted once submitted.",
    submitFailed: "Could not record submission.",
    submitNetworkError: "Network error while recording submission.",
    submittedBanner: "Application submission confirmed.",
    transitionFailed: "Could not update application stage.",
    transitionNetworkError: "Network error while updating stage.",
    bulletSaveFailed: "Could not save tailored bullet update.",
    bulletSaveNetworkError: "Network error while saving edit.",
    coverLetterTitle: "Tailored Cover Letter",
    exportFailed: "Could not export tailored document.",
    exportDocx: "DOCX",
    exportPdf: "HTML/PDF",
    exportJson: "JSON",
  },
  ar: {
    title: "مسار الطلبات",
    findJobs: "وظيفة جديدة",
    applicationColumn: "الدور الوظيفي",
    statusColumn: "الحالة",
    selectAppAria: (role, company) => `اختيار طلب ${role} لدى ${company}`,
    dismissError: "إغلاق الخطأ",
    dismiss: "إغلاق",
    noAppsTitle: "لا توجد طلبات بعد",
    noAppsDesc:
      "اختر وظيفة مناسبة من قائمة الوظائف للبدء في تجهيز سيرتك المخصصة.",
    exploreJobs: "استكشاف الوظائف",
    noFilteredTitle: "لا توجد طلبات في هذا التصفية",
    noFilteredDesc: "اختر تبويباً آخر لعرض الطلبات.",
    noSelectionTitle: "لم يتم تحديد طلب",
    noSelectionDesc: "اختر طلباً من الجدول لمراجعة السيرة المخصصة أو التقديم.",
    approveAndOpen: "اعتماد وفتح الرابط",
    approve: "اعتماد",
    approving: "جارٍ الاعتماد...",
    confirmSubmitted: "تأكيد التقديم",
    confirming: "جارٍ التأكيد...",
    confirmDialogTitle: "تأكيد إرسال الطلب",
    confirmDialogDescription: (role, company) =>
      `هل أتممت إرسال طلبك لوظيفة ${role} لدى ${company}؟ سيتم تسجيل إيصال تأكيد التقديم.`,
    cancel: "إلغاء",
    jobPosting: "الإعلان",
    opensInNewTab: "يفتح في علامة تبويب جديدة",
    stageLabel: "المرحلة:",
    approveFailed: "تعذر اعتماد الطلب.",
    approveNetworkError: "حدث خطأ في الاتصال أثناء اعتماد الطلب.",
    approvedBanner:
      "تم اعتماد الطلب وتجهيزه. أكمل التقديم في الصفحة المفتوحة ثم اضغط تأكيد التقديم.",
    approvedNoUrlBanner:
      "تم اعتماد الطلب وتجهيزه للتقديم. اضغط تأكيد التقديم بعد الإرسال.",
    submitFailed: "تعذر تسجيل التقديم.",
    submitNetworkError: "حدث خطأ في الاتصال أثناء تسجيل التقديم.",
    submittedBanner: "تم تأكيد إرسال الطلب بنجاح.",
    transitionFailed: "تعذر تحديث مرحلة الطلب.",
    transitionNetworkError: "حدث خطأ في الاتصال أثناء تحديث المرحلة.",
    bulletSaveFailed: "تعذر تحديث السطر المخصص.",
    bulletSaveNetworkError: "حدث خطأ في الاتصال أثناء حفظ التعديل.",
    coverLetterTitle: "خطاب التغطية المخصص",
    exportFailed: "تعذر تصدير المستند المخصص.",
    exportDocx: "DOCX",
    exportPdf: "HTML/PDF",
    exportJson: "JSON",
  },
  es: {
    title: "Postulaciones",
    findJobs: "Buscar empleos",
    applicationColumn: "Postulación",
    statusColumn: "Estado",
    selectAppAria: (role, company) =>
      `Seleccionar postulación para ${role} en ${company}`,
    dismissError: "Cerrar error",
    dismiss: "Cerrar",
    noAppsTitle: "Aún no hay postulaciones",
    noAppsDesc:
      "Encuentra una vacante compatible y prepara tu primera postulación basada en evidencia.",
    exploreJobs: "Explorar empleos",
    noFilteredTitle: "Sin postulaciones en esta etapa",
    noFilteredDesc: "Cambia el filtro superior para ver otras etapas.",
    noSelectionTitle: "Ninguna postulación seleccionada",
    noSelectionDesc:
      "Elige una fila de la tabla para revisar los puntos adaptados y confirmar el envío.",
    approveAndOpen: "Aprobar y abrir",
    approve: "Aprobar",
    approving: "Aprobando...",
    confirmSubmitted: "Confirmar envío",
    confirming: "Confirmando...",
    confirmDialogTitle: "Confirmar postulación enviada",
    confirmDialogDescription: (role, company) =>
      `Confirma que enviaste tu postulación para ${role} en ${company}. Esto registrará un comprobante de envío.`,
    cancel: "Cancelar",
    jobPosting: "Oferta",
    opensInNewTab: "se abre en una nueva pestaña",
    stageLabel: "Etapa:",
    approveFailed: "No se pudo aprobar la postulación.",
    approveNetworkError: "Error de red al aprobar la postulación.",
    approvedBanner:
      "Postulación aprobada. Completa el envío en la pestaña abierta y luego pulsa Confirmar envío.",
    approvedNoUrlBanner:
      "Postulación aprobada y lista. Pulsa Confirmar envío cuando termines de postularte.",
    submitFailed: "No se pudo registrar el envío.",
    submitNetworkError: "Error de red al registrar el envío.",
    submittedBanner: "Envío de postulación confirmado.",
    transitionFailed: "No se pudo actualizar la etapa.",
    transitionNetworkError: "Error de red al actualizar la etapa.",
    bulletSaveFailed: "No se pudo guardar el cambio del punto adaptado.",
    bulletSaveNetworkError: "Error de red al guardar el cambio.",
    coverLetterTitle: "Carta de presentación adaptada",
    exportFailed: "No se pudo exportar el documento adaptado.",
    exportDocx: "DOCX",
    exportPdf: "HTML/PDF",
    exportJson: "JSON",
  },
};

interface ApplicationsWorkspaceProps {
  readonly initialApplications: ApplicationItem[];
  readonly initialDocuments: TailoredDocumentItem[];
  readonly locale: string;
}

export const ApplicationsWorkspace = ({
  initialApplications,
  initialDocuments,
  locale,
}: ApplicationsWorkspaceProps) => {
  const router = useRouter();
  const [applications, setApplications] =
    useState<ApplicationItem[]>(initialApplications);
  const [documents, setDocuments] =
    useState<TailoredDocumentItem[]>(initialDocuments);
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>("all");
  const [selectedAppId, setSelectedAppId] = useQueryState("id", parseAsString);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [confirmApp, setConfirmApp] = useState<ApplicationItem | null>(null);

  const resolvedLocale = resolveLocale(locale);
  const copy = APPLICATIONS_COPY[resolvedLocale];

  const refreshApplications = async () => {
    const res = await fetch("/api/nextjob/applications", { cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as {
        applications: ApplicationItem[];
        documents: TailoredDocumentItem[];
      };
      setApplications(payload.applications);
      setDocuments(payload.documents);
      if (!selectedAppId && payload.applications[0]) {
        void setSelectedAppId(payload.applications[0].id);
      }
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
        setErrorBanner(copy.approveFailed);
        return;
      }
      if (safeUrl) {
        window.open(safeUrl, "_blank", "noopener,noreferrer");
      }
      setStatusBanner(safeUrl ? copy.approvedBanner : copy.approvedNoUrlBanner);
    } catch {
      setErrorBanner(copy.approveNetworkError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportDocument = async (
    documentId: string,
    format: "docx" | "pdf_html" | "json",
  ) => {
    setErrorBanner(null);
    try {
      const res = await fetch("/api/nextjob/tailoring/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, format }),
      });
      if (!res.ok) {
        setErrorBanner(copy.exportFailed);
        return;
      }
      const data = (await res.json()) as {
        fileName: string;
        mimeType: string;
        content: string;
      };
      const blob = new Blob([data.content], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = data.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorBanner(copy.exportFailed);
    }
  };

  const handleConfirmSubmitted = async (app: ApplicationItem) => {
    if (isLoading) return;
    setIsLoading(true);
    setStatusBanner(null);
    setErrorBanner(null);
    const safeUrl = getSafeExternalUrl(app.sourceUrl);
    try {
      const submitRes = await fetch("/api/nextjob/applications/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: app.id,
          hasConfirmationSignal: true,
          confirmationText: "Confirmed by candidate",
          submittedUrl: safeUrl ?? undefined,
        }),
      });
      await refreshApplications();
      if (!submitRes.ok) {
        setErrorBanner(copy.submitFailed);
        return;
      }
      setConfirmApp(null);
      setStatusBanner(copy.submittedBanner);
    } catch {
      setErrorBanner(copy.submitNetworkError);
    } finally {
      setIsLoading(false);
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
        setErrorBanner(copy.transitionFailed);
      }
    } catch {
      setErrorBanner(copy.transitionNetworkError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateStatement = async (
    documentId: string,
    statementId: string,
    action: "accept" | "edit" | "reject",
    editedText?: string,
  ) => {
    if (action === "edit" && !editedText?.trim()) return;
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
        await refreshApplications();
      } else {
        setErrorBanner(copy.bulletSaveFailed);
      }
    } catch {
      setErrorBanner(copy.bulletSaveNetworkError);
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

  const safeSelectedSourceUrl = selectedApp
    ? getSafeExternalUrl(selectedApp.sourceUrl)
    : null;

  const selectedDoc = selectedApp?.tailoredDocumentId
    ? (documents.find((d) => d.id === selectedApp.tailoredDocumentId) ?? null)
    : null;

  const isSelectedReadOnly = selectedApp
    ? POST_SUBMISSION_READONLY_STATUSES.has(selectedApp.uiStatus)
    : false;

  const tableColumns = useMemo<ColumnDef<DataTableFeatures, ApplicationItem>[]>(
    () => [
      {
        id: "role",
        header: copy.applicationColumn,
        cell: ({ row }) => {
          const app = row.original;
          const isSelected = selectedApp?.id === app.id;
          return (
            <button
              type="button"
              onClick={() => void setSelectedAppId(app.id)}
              aria-label={copy.selectAppAria(app.roleTitle, app.company)}
              className={`w-full cursor-pointer text-start ${
                isSelected ? "font-semibold" : ""
              }`}
            >
              <div className="text-foreground truncate text-xs font-medium">
                {app.roleTitle}
              </div>
              <div className="text-muted-foreground truncate text-[11px]">
                {app.company}
              </div>
            </button>
          );
        },
      },
      {
        id: "status",
        header: copy.statusColumn,
        cell: ({ row }) => {
          const app = row.original;
          return (
            <Badge variant={getStatusBadgeVariant(app.uiStatus)}>
              {STATUS_LABELS[app.uiStatus][resolvedLocale]}
            </Badge>
          );
        },
      },
    ],
    [selectedApp?.id, resolvedLocale, copy, setSelectedAppId],
  );

  const table = useTable({
    features,
    data: filteredApplications,
    columns: tableColumns,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardHeaderTitle>{copy.title}</DashboardHeaderTitle>
          <Badge variant="secondary" className="tabular-nums">
            {applications.length}
          </Badge>
        </div>

        <Button
          size="sm"
          variant="outline"
          render={<TurboLink href={pathsConfig.dashboard.user.jobs} />}
        >
          <Icons.Plus data-icon="inline-start" />
          <span>{copy.findJobs}</span>
        </Button>
      </DashboardHeader>

      {errorBanner && (
        <Alert variant="destructive" role="alert">
          <Icons.AlertCircle />
          <AlertDescription className="flex w-full items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setErrorBanner(null)}
              aria-label={copy.dismissError}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {statusBanner && (
        <Alert variant="success" role="status">
          <Icons.CheckCircle2 />
          <AlertDescription className="flex w-full items-center justify-between gap-3">
            <span>{statusBanner}</span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setStatusBanner(null)}
              aria-label={copy.dismiss}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <ToggleGroup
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
              : applications.filter((a) => group.statuses.includes(a.uiStatus))
                  .length;
          return (
            <ToggleGroupItem
              key={group.id}
              value={group.id}
              className="gap-1.5 text-xs"
            >
              <span>{group.labels[resolvedLocale]}</span>
              <span className="font-mono text-[10px] tabular-nums opacity-75">
                {count}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      {applications.length === 0 ? (
        <Empty className="py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icons.FileText />
            </EmptyMedia>
            <EmptyTitle>{copy.noAppsTitle}</EmptyTitle>
            <EmptyDescription>{copy.noAppsDesc}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              size="sm"
              render={<TurboLink href={pathsConfig.dashboard.user.jobs} />}
            >
              <Icons.Search data-icon="inline-start" />
              <span>{copy.exploreJobs}</span>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Pipeline DataTable */}
          <div className="lg:col-span-5">
            {filteredApplications.length === 0 ? (
              <Empty className="py-12">
                <EmptyHeader>
                  <EmptyTitle>{copy.noFilteredTitle}</EmptyTitle>
                  <EmptyDescription>{copy.noFilteredDesc}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <DataTable table={table} showPagination={false} />
            )}
          </div>

          {/* Right Column: Detail Studio & Diff Inspector */}
          {selectedApp ? (
            <Card className="relative overflow-hidden lg:col-span-7">
              {selectedApp.uiStatus === "Needs Approval" && (
                <BorderBeam size={160} duration={9} />
              )}
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 border-b">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-xl">
                      {selectedApp.roleTitle}
                    </CardTitle>
                    <Badge
                      variant={getStatusBadgeVariant(selectedApp.uiStatus)}
                    >
                      {STATUS_LABELS[selectedApp.uiStatus][resolvedLocale]}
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
                          ? copy.approving
                          : safeSelectedSourceUrl
                            ? copy.approveAndOpen
                            : copy.approve}
                      </span>
                    </Button>
                  )}

                  {selectedApp.uiStatus === "Ready" && (
                    <Button
                      size="sm"
                      disabled={isLoading}
                      onClick={() => setConfirmApp(selectedApp)}
                    >
                      {isLoading ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <Icons.Send data-icon="inline-start" />
                      )}
                      <span>
                        {isLoading ? copy.confirming : copy.confirmSubmitted}
                      </span>
                    </Button>
                  )}

                  {selectedDoc && (
                    <>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void handleExportDocument(selectedDoc.id, "docx")
                        }
                      >
                        <Icons.Download data-icon="inline-start" />
                        <span>{copy.exportDocx}</span>
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void handleExportDocument(selectedDoc.id, "pdf_html")
                        }
                      >
                        <Icons.Download data-icon="inline-start" />
                        <span>{copy.exportPdf}</span>
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void handleExportDocument(selectedDoc.id, "json")
                        }
                      >
                        <Icons.Download data-icon="inline-start" />
                        <span>{copy.exportJson}</span>
                      </Button>
                    </>
                  )}

                  {safeSelectedSourceUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      render={
                        <a
                          href={safeSelectedSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${copy.jobPosting} (${copy.opensInNewTab})`}
                        />
                      }
                    >
                      <span>{copy.jobPosting}</span>
                      <Icons.ArrowUpRight data-icon="inline-end" />
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex flex-col gap-6 pt-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground text-xs font-medium">
                    {copy.stageLabel}
                  </span>
                  <ToggleGroup
                    variant="outline"
                    size="sm"
                    multiple={false}
                    value={[selectedApp.uiStatus]}
                    onValueChange={(values) => {
                      const next = STAGE_OPTIONS.find((s) => s === values[0]);
                      if (!next || next === selectedApp.uiStatus) return;
                      if (
                        next === "Confirmed" &&
                        selectedApp.uiStatus === "Ready"
                      ) {
                        setConfirmApp(selectedApp);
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
                          {STATUS_LABELS[stage][resolvedLocale]}
                        </ToggleGroupItem>
                      );
                    })}
                  </ToggleGroup>
                </div>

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
                    <Badge variant="outline" className="font-mono text-xs">
                      SHA-256: {selectedApp.receipt.receiptHash.slice(0, 16)}…
                    </Badge>
                  </div>
                )}

                {selectedDoc && (
                  <>
                    <Separator />
                    <VisualDiffViewer
                      locale={locale}
                      statements={selectedDoc.statements.map((s) => ({
                        id: s.id,
                        originalText: s.originalText,
                        proposedText: s.proposedText,
                        status: s.status,
                        sourceClaimIds: s.sourceClaimIds,
                        explanation: s.relevanceReason,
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
                        void handleUpdateStatement(
                          selectedDoc.id,
                          stmtId,
                          "reject",
                        );
                      }}
                      onAcceptStatement={(stmtId) => {
                        void handleUpdateStatement(
                          selectedDoc.id,
                          stmtId,
                          "accept",
                        );
                      }}
                      isReadOnly={isSelectedReadOnly}
                    />
                    {selectedDoc.coverLetter && (
                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">
                            {copy.coverLetterTitle}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <p
                            dir="auto"
                            className="text-muted-foreground text-xs leading-relaxed whitespace-pre-line"
                          >
                            {selectedDoc.coverLetter}
                          </p>
                        </CardContent>
                      </Card>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="flex min-h-[260px] items-center justify-center lg:col-span-7">
              <Empty className="border-0 py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Icons.FileText />
                  </EmptyMedia>
                  <EmptyTitle>{copy.noSelectionTitle}</EmptyTitle>
                  <EmptyDescription>{copy.noSelectionDesc}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </Card>
          )}
        </div>
      )}

      <Dialog
        open={Boolean(confirmApp)}
        onOpenChange={(open) => {
          if (!open && !isLoading) setConfirmApp(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{copy.confirmDialogTitle}</DialogTitle>
            {confirmApp && (
              <DialogDescription>
                {copy.confirmDialogDescription(
                  confirmApp.roleTitle,
                  confirmApp.company,
                )}
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLoading}
              onClick={() => setConfirmApp(null)}
            >
              {copy.cancel}
            </Button>
            <Button
              type="button"
              disabled={isLoading || !confirmApp}
              onClick={() => {
                if (confirmApp) {
                  void handleConfirmSubmitted(confirmApp);
                }
              }}
            >
              {isLoading && <Spinner data-icon="inline-start" />}
              <span>{isLoading ? copy.confirming : copy.confirmSubmitted}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
