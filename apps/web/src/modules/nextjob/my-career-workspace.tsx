"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Card, CardContent, CardHeader } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import {
  DashboardHeader,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

import { CareerImportPanel } from "./career/career-import-panel";
import { ClaimsLedger } from "./career/claims-ledger";
import { WorkPreferencesForm } from "./career/work-preferences-form";

import type {
  CareerClaimItem,
  CareerPreferences,
  CareerWorkspaceData,
  ClaimActionPayload,
} from "./career/types";

interface MyCareerWorkspaceProps {
  readonly initialData: CareerWorkspaceData;
  readonly locale?: string;
}

type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface CareerCopy {
  readonly title: string;
  readonly needsReviewCount: (count: number) => string;
  readonly yrsExperience: (years: number) => string;
  readonly verifiedItems: (count: number) => string;
  readonly importResume: string;
  readonly exportJsonResume: string;
  readonly addExperience: string;
  readonly exportFailed: string;
  readonly dismissError: string;
  readonly dismissNotice: string;
  readonly refreshFailed: string;
  readonly updateFailed: string;
  readonly updateNetworkError: string;
  readonly profileUpdated: string;
  readonly addFailed: string;
  readonly addNetworkError: string;
  readonly experienceAdded: string;
  readonly prefsSaveFailed: string;
  readonly prefsNetworkError: string;
  readonly prefsSaved: string;
}

const CAREER_COPY: Record<SupportedLocale, CareerCopy> = {
  en: {
    title: "My Career",
    needsReviewCount: (count) => `${count} needs review`,
    yrsExperience: (years) => `${years} yrs experience`,
    verifiedItems: (count) => `${count} verified items`,
    importResume: "Import Resume",
    exportJsonResume: "JSON Resume",
    addExperience: "Add Experience",
    exportFailed: "Could not export JSON Resume.",
    dismissError: "Dismiss error",
    dismissNotice: "Dismiss notice",
    refreshFailed: "Could not refresh profile.",
    updateFailed: "Could not update profile item.",
    updateNetworkError: "Network error while updating profile item.",
    profileUpdated: "Profile updated.",
    addFailed: "Could not add experience item.",
    addNetworkError: "Network error while adding experience item.",
    experienceAdded: "Added experience to your profile.",
    prefsSaveFailed: "Could not save job preferences.",
    prefsNetworkError: "Network error while saving job preferences.",
    prefsSaved: "Saved job preferences.",
  },
  ar: {
    title: "ملفي المهني",
    needsReviewCount: (count) => `${count} بانتظار المراجعة`,
    yrsExperience: (years) => `${years} سنوات خبرة`,
    verifiedItems: (count) => `${count} خبرات معتمدة`,
    importResume: "استيراد سيرة ذاتية",
    exportJsonResume: "تصدير JSON Resume",
    addExperience: "إضافة خبرة",
    exportFailed: "تعذر تصدير السيرة بصيغة JSON Resume.",
    dismissError: "إغلاق الخطأ",
    dismissNotice: "إغلاق الإشعار",
    refreshFailed: "تعذر تحديث الملف المهني.",
    updateFailed: "تعذر تحديث عنصر الملف.",
    updateNetworkError: "حدث خطأ في الشبكة أثناء تحديث العنصر.",
    profileUpdated: "تم تحديث الملف المهني.",
    addFailed: "تعذر إضافة الخبرة.",
    addNetworkError: "حدث خطأ في الشبكة أثناء إضافة الخبرة.",
    experienceAdded: "تمت إضافة الخبرة إلى ملفك.",
    prefsSaveFailed: "تعذر حفظ تفضيلات العمل.",
    prefsNetworkError: "حدث خطأ في الشبكة أثناء حفظ تفضيلات العمل.",
    prefsSaved: "تم حفظ تفضيلات العمل.",
  },
  es: {
    title: "Mi Carrera",
    needsReviewCount: (count) => `${count} por revisar`,
    yrsExperience: (years) => `${years} años de experiencia`,
    verifiedItems: (count) => `${count} elementos verificados`,
    importResume: "Importar CV",
    exportJsonResume: "JSON Resume",
    addExperience: "Agregar experiencia",
    exportFailed: "No se pudo exportar el JSON Resume.",
    dismissError: "Cerrar error",
    dismissNotice: "Cerrar aviso",
    refreshFailed: "No se pudo actualizar el perfil.",
    updateFailed: "No se pudo actualizar el elemento del perfil.",
    updateNetworkError: "Error de red al actualizar el elemento del perfil.",
    profileUpdated: "Perfil actualizado.",
    addFailed: "No se pudo agregar el elemento de experiencia.",
    addNetworkError: "Error de red al agregar la experiencia.",
    experienceAdded: "Experiencia agregada a tu perfil.",
    prefsSaveFailed: "No se pudieron guardar las preferencias.",
    prefsNetworkError: "Error de red al guardar las preferencias.",
    prefsSaved: "Preferencias guardadas.",
  },
};

export function MyCareerWorkspace({
  initialData,
  locale = "en",
}: MyCareerWorkspaceProps) {
  const router = useRouter();
  const resolvedLocale = resolveLocale(locale);
  const copy = CAREER_COPY[resolvedLocale];
  const [data, setData] = useState<CareerWorkspaceData>(initialData);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAddClaimOpen, setIsAddClaimOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  async function refreshWorkspace() {
    const response = await fetch("/api/nextjob/career", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(copy.refreshFailed);
    }
    const next = (await response.json()) as CareerWorkspaceData;
    setData(next);
    router.refresh();
  }

  async function handleVerifyAction(
    payload: ClaimActionPayload,
  ): Promise<boolean> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/nextjob/career/claims/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setErrorMessage(copy.updateFailed);
        return false;
      }
      await refreshWorkspace();
      setStatusMessage(copy.profileUpdated);
      return true;
    } catch {
      setErrorMessage(copy.updateNetworkError);
      return false;
    }
  }

  async function handleCreateManualClaim(payload: {
    category: CareerClaimItem["category"];
    title: string;
    organization?: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    description: string;
    skills: string[];
  }): Promise<boolean> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/nextjob/career/claims/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setErrorMessage(copy.addFailed);
        return false;
      }
      await refreshWorkspace();
      setStatusMessage(copy.experienceAdded);
      return true;
    } catch {
      setErrorMessage(copy.addNetworkError);
      return false;
    }
  }

  async function handleExportJsonResume() {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsExporting(true);
    try {
      const response = await fetch("/api/nextjob/career/export/json-resume", {
        cache: "no-store",
      });
      if (!response.ok) {
        setErrorMessage(copy.exportFailed);
        return;
      }
      const jsonText = JSON.stringify(await response.json(), null, 2);
      const blob = new Blob([jsonText], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "resume.json";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMessage(copy.exportFailed);
    } finally {
      setIsExporting(false);
    }
  }

  async function handleSavePreferences(
    next: CareerPreferences,
  ): Promise<boolean> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/nextjob/career/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        setErrorMessage(copy.prefsSaveFailed);
        return false;
      }
      await refreshWorkspace();
      setStatusMessage(copy.prefsSaved);
      return true;
    } catch {
      setErrorMessage(copy.prefsNetworkError);
      return false;
    }
  }

  const verifiedCount = data.claims.filter(
    (claim) => claim.verificationStatus === "verified",
  ).length;
  const pendingCount = data.claims.filter(
    (claim) =>
      claim.verificationStatus === "pending_review" ||
      claim.verificationStatus === "unverified" ||
      claim.verificationStatus === "disputed",
  ).length;

  return (
    <div className="flex w-full flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <DashboardHeaderTitle>{copy.title}</DashboardHeaderTitle>
            {pendingCount > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {copy.needsReviewCount(pendingCount)}
              </Badge>
            )}
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
            {data.profile.headline ? (
              <span>{data.profile.headline}</span>
            ) : null}
            <span>{copy.yrsExperience(data.profile.yearsOfExperience)}</span>
            <span>{copy.verifiedItems(verifiedCount)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isExporting}
            onClick={handleExportJsonResume}
          >
            <Icons.Download data-icon="inline-start" />
            {copy.exportJsonResume}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsImportOpen(true)}
          >
            <Icons.FileText data-icon="inline-start" />
            {copy.importResume}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsAddClaimOpen(true)}
          >
            <Icons.Plus data-icon="inline-start" />
            {copy.addExperience}
          </Button>
        </div>
      </DashboardHeader>

      {errorMessage ? (
        <Alert variant="destructive" role="alert">
          <Icons.AlertCircle />
          <AlertDescription className="flex w-full items-center justify-between gap-3">
            <span>{errorMessage}</span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setErrorMessage(null)}
              aria-label={copy.dismissError}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {statusMessage ? (
        <Alert variant="success" role="status">
          <Icons.CheckCircle2 />
          <AlertDescription className="flex w-full items-center justify-between gap-3">
            <span>{statusMessage}</span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setStatusMessage(null)}
              aria-label={copy.dismissNotice}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <CareerImportPanel
            locale={locale}
            isImportOpen={isImportOpen}
            onImportOpenChange={setIsImportOpen}
            onSuccessMessage={(message) => {
              setErrorMessage(null);
              setStatusMessage(message);
            }}
            onErrorMessage={(message) => {
              setStatusMessage(null);
              setErrorMessage(message);
            }}
            onRefresh={refreshWorkspace}
          />

          <ClaimsLedger
            locale={locale}
            claims={data.claims}
            isAddClaimOpen={isAddClaimOpen}
            onAddClaimOpenChange={setIsAddClaimOpen}
            onVerifyAction={handleVerifyAction}
            onCreateManualClaim={handleCreateManualClaim}
          />
        </div>

        <aside className="flex flex-col gap-6 lg:col-span-4">
          <WorkPreferencesForm
            locale={locale}
            preferences={data.preferences}
            onSavePreferences={handleSavePreferences}
          />
        </aside>
      </div>
    </div>
  );
}

export function MyCareerWorkspaceSkeleton() {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <Skeleton className="h-28 w-full rounded-xl" />
          {Array.from({ length: 3 }).map((_, idx) => (
            <Card key={idx}>
              <CardHeader className="gap-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3.5 w-32" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-12 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="lg:col-span-4">
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
