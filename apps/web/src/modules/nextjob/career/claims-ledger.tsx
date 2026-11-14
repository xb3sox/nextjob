"use client";

import { useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { BorderBeam } from "@workspace/ui-web/border-beam";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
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
import { Field, FieldGroup, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Textarea } from "@workspace/ui-web/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import type { CareerClaimItem, ClaimActionPayload } from "./types";

type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface ClaimsLedgerProps {
  readonly claims: CareerClaimItem[];
  readonly isAddClaimOpen: boolean;
  readonly onAddClaimOpenChange: (open: boolean) => void;
  readonly onVerifyAction: (payload: ClaimActionPayload) => Promise<boolean>;
  readonly onCreateManualClaim: (payload: {
    category: CareerClaimItem["category"];
    title: string;
    organization?: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    description: string;
    skills: string[];
  }) => Promise<boolean>;
  readonly locale?: string;
}

const SELECTABLE_CATEGORIES: readonly CareerClaimItem["category"][] = [
  "experience",
  "skill",
  "achievement",
  "project",
  "education",
  "certification",
  "language",
  "portfolio",
  "recommendation",
  "summary",
];

interface ClaimsLedgerCopy {
  readonly categories: Record<CareerClaimItem["category"], string>;
  readonly statuses: Record<CareerClaimItem["verificationStatus"], string>;
  readonly needsReviewAria: string;
  readonly needsReviewTitle: string;
  readonly needsReviewDesc: string;
  readonly conflictingDetails: string;
  readonly keepExisting: string;
  readonly acceptUpdate: string;
  readonly approve: string;
  readonly edit: string;
  readonly dismiss: string;
  readonly sectionAria: string;
  readonly sectionTitle: string;
  readonly sectionDesc: string;
  readonly addExperience: string;
  readonly filterAll: string;
  readonly emptyTitle: string;
  readonly emptyDesc: string;
  readonly present: string;
  readonly archive: string;
  readonly restore: string;
  readonly editDialogTitle: string;
  readonly editDialogDesc: string;
  readonly addDialogTitle: string;
  readonly addDialogDesc: string;
  readonly categoryLabel: string;
  readonly titleLabel: string;
  readonly orgLabel: string;
  readonly locationLabel: string;
  readonly startDateLabel: string;
  readonly endDateLabel: string;
  readonly startDatePlaceholder: string;
  readonly endDatePlaceholder: string;
  readonly descLabel: string;
  readonly detailsImpactLabel: string;
  readonly skillsLabel: string;
  readonly orgPlaceholder: string;
  readonly titlePlaceholder: string;
  readonly locationPlaceholder: string;
  readonly detailsPlaceholder: string;
  readonly skillsPlaceholder: string;
  readonly cancel: string;
  readonly saveChanges: string;
  readonly adding: string;
  readonly saveExperience: string;
  readonly missingFieldsError: string;
  readonly editFailedError: string;
  readonly createFailedError: string;
}

const CLAIMS_LEDGER_COPY: Record<SupportedLocale, ClaimsLedgerCopy> = {
  en: {
    categories: {
      summary: "Summary",
      experience: "Experience",
      education: "Education",
      skill: "Skill",
      project: "Project",
      certification: "Certification",
      achievement: "Achievement",
      recommendation: "Recommendation",
      portfolio: "Portfolio",
      language: "Language",
    },
    statuses: {
      verified: "Verified",
      pending_review: "Needs Review",
      unverified: "Needs Review",
      disputed: "Conflict",
      rejected: "Rejected",
      archived: "Archived",
    },
    needsReviewAria: "Needs Review Queue",
    needsReviewTitle: "Needs Review",
    needsReviewDesc:
      "Approve imported items before tailored resumes can cite them.",
    conflictingDetails: "Conflicting Details",
    keepExisting: "Keep Existing",
    acceptUpdate: "Accept Update",
    approve: "Approve",
    edit: "Edit",
    dismiss: "Dismiss",
    sectionAria: "Experience & Skills",
    sectionTitle: "Experience & Skills",
    sectionDesc: "Approved items used to build tailored applications.",
    addExperience: "Add Experience",
    filterAll: "All",
    emptyTitle: "No experience items yet",
    emptyDesc:
      "Import a resume or add your work history, projects, and skills.",
    present: "Present",
    archive: "Archive",
    restore: "Restore",
    editDialogTitle: "Edit Experience",
    editDialogDesc: "Update details used to tailor your resume.",
    addDialogTitle: "Add Experience",
    addDialogDesc:
      "Add a role, project, skill, or achievement to your profile.",
    categoryLabel: "Category",
    titleLabel: "Title",
    orgLabel: "Organization",
    locationLabel: "Location",
    startDateLabel: "Start Date",
    endDateLabel: "End Date",
    startDatePlaceholder: "YYYY-MM",
    endDatePlaceholder: "YYYY-MM (or blank)",
    descLabel: "Description",
    detailsImpactLabel: "Details & Impact",
    skillsLabel: "Skills (comma-separated)",
    orgPlaceholder: "Acme Cloud",
    titlePlaceholder: "Staff Frontend Engineer",
    locationPlaceholder: "Remote",
    detailsPlaceholder:
      "Describe your responsibilities, achievements, and metrics...",
    skillsPlaceholder: "TypeScript, React, Next.js",
    cancel: "Cancel",
    saveChanges: "Save Changes",
    adding: "Adding...",
    saveExperience: "Save Experience",
    missingFieldsError: "Title and description are required.",
    editFailedError: "Could not save changes. Please check inputs and retry.",
    createFailedError:
      "Could not add experience. Please check inputs and retry.",
  },
  ar: {
    categories: {
      summary: "ملخص",
      experience: "خبرة",
      education: "تعليم",
      skill: "مهارة",
      project: "مشروع",
      certification: "شهادة",
      achievement: "إنجاز",
      recommendation: "توصية",
      portfolio: "معرض أعمال",
      language: "لغة",
    },
    statuses: {
      verified: "معتمد",
      pending_review: "بانتظار المراجعة",
      unverified: "بانتظار المراجعة",
      disputed: "تعارض",
      rejected: "مرفوض",
      archived: "مؤرشف",
    },
    needsReviewAria: "قائمة بانتظار المراجعة",
    needsReviewTitle: "بانتظار المراجعة",
    needsReviewDesc:
      "اعتمد العناصر المستوردة قبل الاستشهاد بها في السير الذاتية المخصصة.",
    conflictingDetails: "تفاصيل متعارضة",
    keepExisting: "الإبقاء على الحالي",
    acceptUpdate: "اعتماد التحديث",
    approve: "اعتماد",
    edit: "تعديل",
    dismiss: "رفض",
    sectionAria: "الخبرات والمهارات",
    sectionTitle: "الخبرات والمهارات",
    sectionDesc: "العناصر المعتمدة المستخدمة في إعداد الطلبات المخصصة.",
    addExperience: "إضافة خبرة",
    filterAll: "الكل",
    emptyTitle: "لا توجد خبرات بعد",
    emptyDesc: "استورد سيرة ذاتية أو أضف خبراتك ومشاريعك ومهاراتك.",
    present: "حتى الآن",
    archive: "أرشفة",
    restore: "استعادة",
    editDialogTitle: "تعديل الخبرة",
    editDialogDesc: "حدّث التفاصيل المستخدمة في تخصيص سيرتك الذاتية.",
    addDialogTitle: "إضافة خبرة",
    addDialogDesc: "أضف دوراً وظيفياً أو مشروعاً أو مهارة أو إنجازاً إلى ملفك.",
    categoryLabel: "الفئة",
    titleLabel: "المسمى / العنوان",
    orgLabel: "الجهة / الشركة",
    locationLabel: "الموقع",
    startDateLabel: "تاريخ البدء",
    endDateLabel: "تاريخ الانتهاء",
    startDatePlaceholder: "YYYY-MM",
    endDatePlaceholder: "YYYY-MM (أو فارغ)",
    descLabel: "الوصف",
    detailsImpactLabel: "التفاصيل والأثر",
    skillsLabel: "المهارات (مفصولة بفاصلة)",
    orgPlaceholder: "شركة أكمي السحابية",
    titlePlaceholder: "مهندس واجهات أمامية رئيسي",
    locationPlaceholder: "عن بُعد",
    detailsPlaceholder: "اشرح مسؤولياتك وإنجازاتك والأرقام المحققة...",
    skillsPlaceholder: "TypeScript, React, Next.js",
    cancel: "إلغاء",
    saveChanges: "حفظ التعديلات",
    adding: "جارٍ الإضافة...",
    saveExperience: "حفظ الخبرة",
    missingFieldsError: "العنوان والوصف مطلوبان.",
    editFailedError: "تعذر حفظ التعديلات. تحقق من الحقول وحاول مجدداً.",
    createFailedError: "تعذر إضافة الخبرة. تحقق من الحقول وحاول مجدداً.",
  },
  es: {
    categories: {
      summary: "Resumen",
      experience: "Experiencia",
      education: "Educación",
      skill: "Habilidad",
      project: "Proyecto",
      certification: "Certificación",
      achievement: "Logro",
      recommendation: "Recomendación",
      portfolio: "Portafolio",
      language: "Idioma",
    },
    statuses: {
      verified: "Verificado",
      pending_review: "Por revisar",
      unverified: "Por revisar",
      disputed: "Conflicto",
      rejected: "Rechazado",
      archived: "Archivado",
    },
    needsReviewAria: "Cola por revisar",
    needsReviewTitle: "Por revisar",
    needsReviewDesc:
      "Aprueba los elementos importados antes de citarlos en tus CV adaptados.",
    conflictingDetails: "Detalles en conflicto",
    keepExisting: "Mantener actual",
    acceptUpdate: "Aceptar actualización",
    approve: "Aprobar",
    edit: "Editar",
    dismiss: "Descartar",
    sectionAria: "Experiencia y Habilidades",
    sectionTitle: "Experiencia y Habilidades",
    sectionDesc:
      "Elementos aprobados que se utilizan en postulaciones adaptadas.",
    addExperience: "Agregar experiencia",
    filterAll: "Todas",
    emptyTitle: "Aún no hay experiencia",
    emptyDesc:
      "Importa un CV o agrega tu historial laboral, proyectos y habilidades.",
    present: "Actualidad",
    archive: "Archivar",
    restore: "Restaurar",
    editDialogTitle: "Editar experiencia",
    editDialogDesc: "Actualiza los detalles usados para adaptar tu currículum.",
    addDialogTitle: "Agregar experiencia",
    addDialogDesc: "Agrega un puesto, proyecto, habilidad o logro a tu perfil.",
    categoryLabel: "Categoría",
    titleLabel: "Título",
    orgLabel: "Organización",
    locationLabel: "Ubicación",
    startDateLabel: "Fecha de inicio",
    endDateLabel: "Fecha de fin",
    startDatePlaceholder: "AAAA-MM",
    endDatePlaceholder: "AAAA-MM (o vacío)",
    descLabel: "Descripción",
    detailsImpactLabel: "Detalles e impacto",
    skillsLabel: "Habilidades (separadas por comas)",
    orgPlaceholder: "Acme Cloud",
    titlePlaceholder: "Staff Frontend Engineer",
    locationPlaceholder: "Remoto",
    detailsPlaceholder: "Describe tus responsabilidades, logros y métricas...",
    skillsPlaceholder: "TypeScript, React, Next.js",
    cancel: "Cancelar",
    saveChanges: "Guardar cambios",
    adding: "Agregando...",
    saveExperience: "Guardar experiencia",
    missingFieldsError: "El título y la descripción son obligatorios.",
    editFailedError:
      "No se pudieron guardar los cambios. Revisa los datos e inténtalo de nuevo.",
    createFailedError:
      "No se pudo agregar la experiencia. Revisa los datos e inténtalo de nuevo.",
  },
};

function getStatusBadgeVariant(status: CareerClaimItem["verificationStatus"]) {
  switch (status) {
    case "verified":
      return "success";
    case "disputed":
      return "destructive";
    case "pending_review":
    case "unverified":
      return "secondary";
    default:
      return "outline";
  }
}

export function ClaimsLedger({
  claims,
  isAddClaimOpen,
  onAddClaimOpenChange,
  onVerifyAction,
  onCreateManualClaim,
  locale = "en",
}: ClaimsLedgerProps) {
  const copy = CLAIMS_LEDGER_COPY[resolveLocale(locale)];
  const categoryOptions = useMemo(
    () =>
      SELECTABLE_CATEGORIES.map((value) => ({
        value,
        label: copy.categories[value],
      })),
    [copy],
  );

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  const [editingClaim, setEditingClaim] = useState<CareerClaimItem | null>(
    null,
  );
  const [editTitle, setEditTitle] = useState("");
  const [editOrg, setEditOrg] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const [newCategory, setNewCategory] =
    useState<CareerClaimItem["category"]>("experience");
  const [newTitle, setNewTitle] = useState("");
  const [newOrg, setNewOrg] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newStartDate, setNewStartDate] = useState("");
  const [newEndDate, setNewEndDate] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSkills, setNewSkills] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const pendingClaims = useMemo(
    () =>
      claims.filter(
        (claim) =>
          claim.verificationStatus === "pending_review" ||
          claim.verificationStatus === "unverified" ||
          claim.verificationStatus === "disputed",
      ),
    [claims],
  );

  const activeLedgerClaims = useMemo(
    () =>
      claims.filter(
        (claim) =>
          claim.verificationStatus === "verified" ||
          claim.verificationStatus === "archived",
      ),
    [claims],
  );

  const ledgerClaims = useMemo(() => {
    if (selectedCategory === "all") return activeLedgerClaims;
    return activeLedgerClaims.filter(
      (claim) => claim.category === selectedCategory,
    );
  }, [activeLedgerClaims, selectedCategory]);

  async function runAction(payload: ClaimActionPayload): Promise<boolean> {
    setBusyClaimId(payload.claimId);
    try {
      return await onVerifyAction(payload);
    } finally {
      setBusyClaimId(null);
    }
  }

  function handleEditDialogOpenChange(open: boolean) {
    if (!open) {
      setEditingClaim(null);
      setEditError(null);
    }
  }

  function handleAddDialogOpenChange(open: boolean) {
    setCreateError(null);
    onAddClaimOpenChange(open);
  }

  function openEditDialog(claim: CareerClaimItem) {
    setEditingClaim(claim);
    setEditTitle(claim.title);
    setEditOrg(claim.organization ?? "");
    setEditStartDate(claim.startDate ?? "");
    setEditEndDate(claim.endDate ?? "");
    setEditDescription(claim.description);
    setEditSkills(claim.skills.join(", "));
    setEditError(null);
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingClaim) return;
    setEditError(null);
    const trimmedTitle = editTitle.trim();
    const trimmedDescription = editDescription.trim();
    if (!trimmedTitle || !trimmedDescription) {
      setEditError(copy.missingFieldsError);
      return;
    }

    try {
      const ok = await runAction({
        claimId: editingClaim.id,
        action: "edit",
        updates: {
          title: trimmedTitle,
          organization: editOrg.trim() ? editOrg.trim() : null,
          startDate: editStartDate.trim() ? editStartDate.trim() : null,
          endDate: editEndDate.trim() ? editEndDate.trim() : null,
          description: trimmedDescription,
          skills: editSkills
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        },
      });
      if (ok) {
        setEditingClaim(null);
        setEditError(null);
      } else {
        setEditError(copy.editFailedError);
      }
    } catch {
      setEditError(copy.editFailedError);
    }
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    if (!newTitle.trim() || !newDescription.trim()) {
      setCreateError(copy.missingFieldsError);
      return;
    }
    setIsCreating(true);
    try {
      const ok = await onCreateManualClaim({
        category: newCategory,
        title: newTitle.trim(),
        organization: newOrg.trim() || undefined,
        location: newLocation.trim() || undefined,
        startDate: newStartDate.trim() || undefined,
        endDate: newEndDate.trim() || undefined,
        description: newDescription.trim(),
        skills: newSkills
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      });
      if (ok) {
        setNewTitle("");
        setNewOrg("");
        setNewLocation("");
        setNewStartDate("");
        setNewEndDate("");
        setNewDescription("");
        setNewSkills("");
        setCreateError(null);
        onAddClaimOpenChange(false);
      } else {
        setCreateError(copy.createFailedError);
      }
    } catch {
      setCreateError(copy.createFailedError);
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {pendingClaims.length > 0 ? (
        <Card
          aria-label={copy.needsReviewAria}
          className="relative overflow-hidden"
        >
          <BorderBeam size={160} duration={10} />
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Icons.AlertCircle className="text-primary size-4" />
              <CardTitle className="text-base">
                {copy.needsReviewTitle}
              </CardTitle>
              <Badge variant="secondary" className="tabular-nums">
                {pendingClaims.length}
              </Badge>
            </div>
            <CardDescription>{copy.needsReviewDesc}</CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-3">
            {pendingClaims.map((claim) => (
              <Card key={claim.id}>
                <CardHeader className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {copy.categories[claim.category]}
                    </Badge>
                    <Badge
                      variant={getStatusBadgeVariant(claim.verificationStatus)}
                    >
                      {copy.statuses[claim.verificationStatus]}
                    </Badge>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <CardTitle className="text-base">{claim.title}</CardTitle>
                    {claim.organization ? (
                      <CardDescription>
                        {claim.organization}
                        {claim.location ? ` · ${claim.location}` : ""}
                      </CardDescription>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed">{claim.description}</p>

                  {claim.conflictDetails ? (
                    <Alert variant="destructive">
                      <Icons.AlertCircle />
                      <AlertTitle>{copy.conflictingDetails}</AlertTitle>
                      <AlertDescription className="flex w-full flex-col gap-2 text-xs">
                        <p>{claim.conflictDetails.reason}</p>
                        <Trace>
                          {claim.conflictDetails.differences.map((diff) => (
                            <TraceLine
                              key={diff.field}
                              status="error"
                              className="text-xs"
                            >
                              <TraceIcon>
                                <Icons.AlertCircle />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible font-medium whitespace-normal capitalize">
                                {diff.field}:
                              </TraceTitle>
                              <TraceDescription className="whitespace-normal">
                                {diff.existingValue} → {diff.proposedValue}
                              </TraceDescription>
                            </TraceLine>
                          ))}
                        </Trace>
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </CardContent>

                <CardFooter className="flex flex-wrap gap-2 border-t pt-4">
                  {claim.conflictDetails ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyClaimId === claim.id}
                        onClick={() =>
                          runAction({
                            claimId: claim.id,
                            action: "resolve_conflict_keep_existing",
                          })
                        }
                      >
                        {copy.keepExisting}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyClaimId === claim.id}
                        onClick={() =>
                          runAction({
                            claimId: claim.id,
                            action: "resolve_conflict_accept_proposed",
                          })
                        }
                      >
                        {copy.acceptUpdate}
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        runAction({ claimId: claim.id, action: "confirm" })
                      }
                    >
                      <Icons.Check data-icon="inline-start" />
                      {copy.approve}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyClaimId === claim.id}
                    onClick={() => openEditDialog(claim)}
                  >
                    {copy.edit}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyClaimId === claim.id}
                    onClick={() =>
                      runAction({ claimId: claim.id, action: "reject" })
                    }
                  >
                    {copy.dismiss}
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <section aria-label={copy.sectionAria} className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {copy.sectionTitle}
            </h2>
            <p className="text-muted-foreground text-xs">{copy.sectionDesc}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => handleAddDialogOpenChange(true)}
          >
            <Icons.Plus data-icon="inline-start" />
            {copy.addExperience}
          </Button>
        </div>

        <ToggleGroup
          variant="outline"
          size="sm"
          multiple={false}
          value={[selectedCategory]}
          onValueChange={(values) => {
            const next = values[0];
            setSelectedCategory(next ?? "all");
          }}
        >
          <ToggleGroupItem value="all">
            {copy.filterAll} ({activeLedgerClaims.length})
          </ToggleGroupItem>
          {categoryOptions.map((category) => {
            const count = activeLedgerClaims.filter(
              (c) => c.category === category.value,
            ).length;
            if (count === 0) return null;
            return (
              <ToggleGroupItem key={category.value} value={category.value}>
                {category.label} ({count})
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>

        {ledgerClaims.length === 0 ? (
          <Empty className="border py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icons.FileText />
              </EmptyMedia>
              <EmptyTitle>{copy.emptyTitle}</EmptyTitle>
              <EmptyDescription>{copy.emptyDesc}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAddDialogOpenChange(true)}
              >
                {copy.addExperience}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {ledgerClaims.map((claim) => (
              <Card key={claim.id}>
                <CardHeader className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {copy.categories[claim.category]}
                    </Badge>
                    <Badge
                      variant={getStatusBadgeVariant(claim.verificationStatus)}
                    >
                      {copy.statuses[claim.verificationStatus]}
                    </Badge>
                    {claim.startDate ? (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {claim.startDate} –{" "}
                        {claim.isCurrent
                          ? copy.present
                          : (claim.endDate ?? copy.present)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <CardTitle className="text-base">{claim.title}</CardTitle>
                    {claim.organization ? (
                      <CardDescription>
                        {claim.organization}
                        {claim.location ? ` · ${claim.location}` : ""}
                      </CardDescription>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed">{claim.description}</p>
                  {claim.metrics.length > 0 || claim.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {claim.metrics.map((metric, mIdx) => (
                        <Badge
                          key={`${claim.id}-metric-${metric}-${mIdx}`}
                          variant="success"
                        >
                          {metric}
                        </Badge>
                      ))}
                      {claim.skills.map((skill, sIdx) => (
                        <Badge
                          key={`${claim.id}-skill-${skill}-${sIdx}`}
                          variant="secondary"
                        >
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </CardContent>

                <CardFooter className="flex flex-wrap gap-2 border-t pt-4">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyClaimId === claim.id}
                    onClick={() => openEditDialog(claim)}
                  >
                    {copy.edit}
                  </Button>
                  {claim.verificationStatus === "verified" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        runAction({ claimId: claim.id, action: "archive" })
                      }
                    >
                      {copy.archive}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        runAction({ claimId: claim.id, action: "confirm" })
                      }
                    >
                      {copy.restore}
                    </Button>
                  )}
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(editingClaim)}
        onOpenChange={handleEditDialogOpenChange}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{copy.editDialogTitle}</DialogTitle>
            <DialogDescription>{copy.editDialogDesc}</DialogDescription>
          </DialogHeader>

          {editError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{editError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="edit-claim-title">
                  {copy.titleLabel}
                </FieldLabel>
                <Input
                  id="edit-claim-title"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-claim-org">
                  {copy.orgLabel}
                </FieldLabel>
                <Input
                  id="edit-claim-org"
                  value={editOrg}
                  onChange={(event) => setEditOrg(event.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="edit-claim-start-date">
                    {copy.startDateLabel}
                  </FieldLabel>
                  <Input
                    id="edit-claim-start-date"
                    value={editStartDate}
                    onChange={(event) => setEditStartDate(event.target.value)}
                    placeholder={copy.startDatePlaceholder}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-claim-end-date">
                    {copy.endDateLabel}
                  </FieldLabel>
                  <Input
                    id="edit-claim-end-date"
                    value={editEndDate}
                    onChange={(event) => setEditEndDate(event.target.value)}
                    placeholder={copy.endDatePlaceholder}
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="edit-claim-desc">
                  {copy.descLabel}
                </FieldLabel>
                <Textarea
                  id="edit-claim-desc"
                  rows={4}
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-claim-skills">
                  {copy.skillsLabel}
                </FieldLabel>
                <Input
                  id="edit-claim-skills"
                  value={editSkills}
                  onChange={(event) => setEditSkills(event.target.value)}
                />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleEditDialogOpenChange(false)}
              >
                {copy.cancel}
              </Button>
              <Button
                type="submit"
                disabled={
                  !editTitle.trim() ||
                  !editDescription.trim() ||
                  busyClaimId === editingClaim?.id
                }
              >
                {copy.saveChanges}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddClaimOpen} onOpenChange={handleAddDialogOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{copy.addDialogTitle}</DialogTitle>
            <DialogDescription>{copy.addDialogDesc}</DialogDescription>
          </DialogHeader>

          {createError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{createError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="claim-category-select">
                    {copy.categoryLabel}
                  </FieldLabel>
                  <Select
                    items={categoryOptions}
                    value={newCategory}
                    onValueChange={(value) => {
                      const matched = categoryOptions.find(
                        (item) => item.value === value,
                      );
                      if (matched) {
                        setNewCategory(matched.value);
                      }
                    }}
                  >
                    <SelectTrigger
                      id="claim-category-select"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map((category) => (
                        <SelectItem key={category.value} value={category.value}>
                          {category.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-org">
                    {copy.orgLabel}
                  </FieldLabel>
                  <Input
                    id="new-claim-org"
                    value={newOrg}
                    onChange={(event) => setNewOrg(event.target.value)}
                    placeholder={copy.orgPlaceholder}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="new-claim-title">
                    {copy.titleLabel}
                  </FieldLabel>
                  <Input
                    id="new-claim-title"
                    value={newTitle}
                    onChange={(event) => setNewTitle(event.target.value)}
                    placeholder={copy.titlePlaceholder}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-location">
                    {copy.locationLabel}
                  </FieldLabel>
                  <Input
                    id="new-claim-location"
                    value={newLocation}
                    onChange={(event) => setNewLocation(event.target.value)}
                    placeholder={copy.locationPlaceholder}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="new-claim-start-date">
                    {copy.startDateLabel}
                  </FieldLabel>
                  <Input
                    id="new-claim-start-date"
                    value={newStartDate}
                    onChange={(event) => setNewStartDate(event.target.value)}
                    placeholder={copy.startDatePlaceholder}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-end-date">
                    {copy.endDateLabel}
                  </FieldLabel>
                  <Input
                    id="new-claim-end-date"
                    value={newEndDate}
                    onChange={(event) => setNewEndDate(event.target.value)}
                    placeholder={copy.endDatePlaceholder}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="new-claim-desc">
                  {copy.detailsImpactLabel}
                </FieldLabel>
                <Textarea
                  id="new-claim-desc"
                  rows={4}
                  value={newDescription}
                  onChange={(event) => setNewDescription(event.target.value)}
                  placeholder={copy.detailsPlaceholder}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="new-claim-skills">
                  {copy.skillsLabel}
                </FieldLabel>
                <Input
                  id="new-claim-skills"
                  value={newSkills}
                  onChange={(event) => setNewSkills(event.target.value)}
                  placeholder={copy.skillsPlaceholder}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleAddDialogOpenChange(false)}
              >
                {copy.cancel}
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating ? copy.adding : copy.saveExperience}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
