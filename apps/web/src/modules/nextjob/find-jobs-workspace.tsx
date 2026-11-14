"use client";

import { useRouter } from "next/navigation";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { BlurFade } from "@workspace/ui-web/blur-fade";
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
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Icons } from "@workspace/ui-web/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui-web/input-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui-web/sheet";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { Toggle } from "@workspace/ui-web/toggle";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import { pathsConfig } from "~/config/paths";
import {
  DashboardHeader,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { TurboLink } from "~/modules/common/turbo-link";

import { getSafeExternalUrl } from "./safe-url";

import type { jobWithFitSchema } from "@workspace/api/schema";
import type * as z from "zod";

type JobWithFit = z.infer<typeof jobWithFitSchema>;

const jobQueryParsers = {
  search: parseAsString.withDefault(""),
  workMode: parseAsString.withDefault("all"),
  eligibility: parseAsString.withDefault("all"),
  savedOnly: parseAsBoolean.withDefault(false),
};

interface JobQueryFilters {
  readonly search: string;
  readonly workMode: string;
  readonly eligibility: string;
  readonly savedOnly: boolean;
}

function buildJobsQueryParams(filters: JobQueryFilters): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.workMode !== "all") params.set("workMode", filters.workMode);
  if (filters.eligibility !== "all") {
    params.set("eligibility", filters.eligibility);
  }
  if (filters.savedOnly) {
    params.set("savedOnly", "true");
  }
  return params.toString();
}

async function requestFilteredJobs(
  queryParams: string,
  signal?: AbortSignal,
): Promise<JobWithFit[] | null> {
  const res = await fetch(`/api/nextjob/jobs?${queryParams}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { jobs: JobWithFit[] };
  return data.jobs;
}

const formatCompactSalary = (
  min: number | null,
  max: number | null,
  currency: string | null,
): string | null => {
  if (!min && !max) return null;
  const cur = currency ?? "$";
  const fmt = (val: number) =>
    val >= 1000 ? `${cur}${Math.round(val / 1000)}k` : `${cur}${val}`;
  if (min && max && min !== max) return `${fmt(min)} - ${fmt(max)}/yr`;
  return `${fmt(min ?? max ?? 0)}/yr`;
};

const getEligibilityBadgeVariant = (
  status: JobWithFit["eligibilityStatus"],
) => {
  switch (status) {
    case "eligible":
      return "success";
    case "ineligible":
      return "destructive";
    default:
      return "secondary";
  }
};

type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface FindJobsCopy {
  readonly eligible: string;
  readonly ineligible: string;
  readonly needsReview: string;
  readonly refreshError: string;
  readonly connectionError: string;
  readonly filterError: string;
  readonly syncSuccess: (source: string, count: number) => string;
  readonly syncError: string;
  readonly syncNetworkError: string;
  readonly saveError: string;
  readonly saveNetworkError: string;
  readonly prepareError: string;
  readonly prepareQuotaError: string;
  readonly prepareNetworkError: string;
  readonly updatesTitle: string;
  readonly updatesDesc: (count: number) => string;
  readonly reviewProfile: string;
  readonly pageTitle: string;
  readonly refresh: string;
  readonly dismissError: string;
  readonly dismiss: string;
  readonly searchPlaceholder: string;
  readonly clearSearch: string;
  readonly filterAll: string;
  readonly filterRemote: string;
  readonly filterHybrid: string;
  readonly filterOnSite: string;
  readonly eligibleOnly: string;
  readonly savedFilter: string;
  readonly resetFilters: string;
  readonly emptyTitle: string;
  readonly emptyDesc: string;
  readonly yrsSuffix: (years: number) => string;
  readonly matchScoreAria: (score: number) => string;
  readonly whyThisFits: string;
  readonly saveAria: (saved: boolean) => string;
  readonly saved: string;
  readonly save: string;
  readonly preparing: string;
  readonly tailorAndApply: string;
  readonly eligibilityHeading: string;
  readonly eligibilityFallback: (label: string) => string;
  readonly whyMatchesHeading: string;
  readonly requirementsMetHeading: string;
  readonly missingRequirementsHeading: string;
  readonly allSkillsMatch: string;
  readonly roleOverviewHeading: string;
  readonly originalPosting: (source: string) => string;
  readonly workModeLabels: Record<JobWithFit["workMode"], string>;
}

const FIND_JOBS_COPY: Record<SupportedLocale, FindJobsCopy> = {
  en: {
    eligible: "Eligible",
    ineligible: "Ineligible",
    needsReview: "Needs Review",
    refreshError: "Unable to refresh job matches right now.",
    connectionError: "Connection error while loading job matches.",
    filterError: "Could not apply filters right now.",
    syncSuccess: (source, count) => `Synced ${source}: ${count} active roles.`,
    syncError: "Failed to sync job sources. Please try again.",
    syncNetworkError: "Network error while refreshing jobs.",
    saveError: "Could not update saved role status.",
    saveNetworkError: "Network error while saving role.",
    prepareError: "Could not prepare application. Please try again.",
    prepareQuotaError:
      "Daily tailoring limit reached. Upgrade your plan or try again tomorrow.",
    prepareNetworkError: "Network error while preparing tailored application.",
    updatesTitle: "Profile updates need review",
    updatesDesc: (count) =>
      `${count} imported item(s) waiting for confirmation before tailoring resumes.`,
    reviewProfile: "Review Profile",
    pageTitle: "Find Jobs",
    refresh: "Refresh",
    dismissError: "Dismiss error",
    dismiss: "Dismiss",
    searchPlaceholder: "Search by role, company, or skill...",
    clearSearch: "Clear search",
    filterAll: "All",
    filterRemote: "Remote",
    filterHybrid: "Hybrid",
    filterOnSite: "On-site",
    eligibleOnly: "Eligible only",
    savedFilter: "Saved",
    resetFilters: "Reset filters",
    emptyTitle: "No matching jobs found",
    emptyDesc: "Try adjusting your search keywords or clearing filters.",
    yrsSuffix: (years) => `${years}+ yrs`,
    matchScoreAria: (score) => `Match score ${score}%`,
    whyThisFits: "Why this fits",
    saveAria: (isSaved) => (isSaved ? "Unsave role" : "Save role"),
    saved: "Saved",
    save: "Save",
    preparing: "Preparing...",
    tailorAndApply: "Tailor & Apply",
    eligibilityHeading: "Eligibility",
    eligibilityFallback: (label) => `Eligibility status: ${label}`,
    whyMatchesHeading: "Why this matches your profile",
    requirementsMetHeading: "Requirements met",
    missingRequirementsHeading: "Missing requirements",
    allSkillsMatch: "All required skills match your profile.",
    roleOverviewHeading: "Role overview",
    originalPosting: (source) => `Original Posting (${source})`,
    workModeLabels: {
      remote: "Remote",
      hybrid: "Hybrid",
      "on-site": "On-site",
      any: "Flexible",
    },
  },
  ar: {
    eligible: "مؤهل",
    ineligible: "غير مؤهل",
    needsReview: "يحتاج مراجعة",
    refreshError: "تعذر تحديث قائمة الوظائف حالياً.",
    connectionError: "حدث خطأ في الاتصال أثناء تحميل الوظائف.",
    filterError: "تعذر تطبيق الفلاتر حالياً.",
    syncSuccess: (source, count) =>
      `تمت مزامنة ${source}: ${count} وظيفة نشطة.`,
    syncError: "تعذر تحديث مصادر الوظائف. يرجى المحاولة لاحقاً.",
    syncNetworkError: "تعذر الاتصال بخدمة الوظائف.",
    saveError: "تعذر تحديث حالة الحفظ.",
    saveNetworkError: "حدث خطأ أثناء حفظ الوظيفة.",
    prepareError: "تعذر تجهيز الطلب. يرجى المحاولة مرة أخرى.",
    prepareQuotaError:
      "تم بلوغ الحد اليومي لتخصيص الطلبات. يرجى الترقية أو المحاولة غداً.",
    prepareNetworkError: "حدث خطأ في الشبكة أثناء تجهيز الطلب.",
    updatesTitle: "تجربة تحتاج لمراجعتك",
    updatesDesc: (count) =>
      `لديك ${count} خبرات جديدة بانتظار المراجعة لاستخدامها في طلباتك.`,
    reviewProfile: "مراجعة الملف",
    pageTitle: "الوظائف المتاحة",
    refresh: "تحديث",
    dismissError: "إغلاق الخطأ",
    dismiss: "إغلاق",
    searchPlaceholder: "ابحث بالمسمى أو الشركة أو المهارة...",
    clearSearch: "مسح البحث",
    filterAll: "الكل",
    filterRemote: "عن بُعد",
    filterHybrid: "هجين",
    filterOnSite: "حضوري",
    eligibleOnly: "المؤهلة فقط",
    savedFilter: "المحفوظة",
    resetFilters: "إعادة ضبط التصفية",
    emptyTitle: "لا توجد نتائج مطابقة",
    emptyDesc: "جرّب تعديل كلمات البحث أو إزالة الفلاتر.",
    yrsSuffix: (years) => `${years}+ سنوات`,
    matchScoreAria: (score) => `نسبة التطابق ${score}%`,
    whyThisFits: "لماذا تناسبك؟",
    saveAria: (isSaved) => (isSaved ? "إلغاء حفظ الوظيفة" : "حفظ الوظيفة"),
    saved: "محفوظة",
    save: "حفظ",
    preparing: "جارٍ التحضير...",
    tailorAndApply: "تخصيص وتقديم",
    eligibilityHeading: "الأهلية",
    eligibilityFallback: (label) => `حالة الأهلية: ${label}`,
    whyMatchesHeading: "لماذا تناسب ملفك",
    requirementsMetHeading: "المتطلبات المستوفاة",
    missingRequirementsHeading: "المتطلبات الناقصة",
    allSkillsMatch: "جميع المهارات المطلوبة متوفرة في ملفك.",
    roleOverviewHeading: "وصف الوظيفة",
    originalPosting: (source) => `الإعلان الأصلي (${source})`,
    workModeLabels: {
      remote: "عن بُعد",
      hybrid: "هجين",
      "on-site": "حضوري",
      any: "مرن",
    },
  },
  es: {
    eligible: "Elegible",
    ineligible: "No elegible",
    needsReview: "Requiere revisión",
    refreshError: "No se pueden actualizar las vacantes ahora mismo.",
    connectionError: "Error de conexión al cargar vacantes compatibles.",
    filterError: "No se pudieron aplicar los filtros ahora mismo.",
    syncSuccess: (source, count) =>
      `${source} sincronizado: ${count} vacantes activas.`,
    syncError: "Error al sincronizar fuentes de empleo. Inténtalo de nuevo.",
    syncNetworkError: "Error de red al actualizar las vacantes.",
    saveError: "No se pudo actualizar el estado guardado.",
    saveNetworkError: "Error de red al guardar la vacante.",
    prepareError: "No se pudo preparar la postulación. Inténtalo de nuevo.",
    prepareQuotaError:
      "Límite diario de adaptación alcanzado. Mejora tu plan o inténtalo mañana.",
    prepareNetworkError: "Error de red al preparar la postulación adaptada.",
    updatesTitle: "Actualizaciones del perfil por revisar",
    updatesDesc: (count) =>
      `${count} elemento(s) importado(s) esperan confirmación antes de adaptar tu CV.`,
    reviewProfile: "Revisar perfil",
    pageTitle: "Buscar empleos",
    refresh: "Actualizar",
    dismissError: "Cerrar error",
    dismiss: "Cerrar",
    searchPlaceholder: "Buscar por puesto, empresa o habilidad...",
    clearSearch: "Limpiar búsqueda",
    filterAll: "Todas",
    filterRemote: "Remoto",
    filterHybrid: "Híbrido",
    filterOnSite: "Presencial",
    eligibleOnly: "Solo elegibles",
    savedFilter: "Guardadas",
    resetFilters: "Restablecer filtros",
    emptyTitle: "No se encontraron vacantes",
    emptyDesc: "Prueba ajustar tu búsqueda o limpiar los filtros.",
    yrsSuffix: (years) => `${years}+ años`,
    matchScoreAria: (score) => `Compatibilidad ${score}%`,
    whyThisFits: "Por qué encaja",
    saveAria: (isSaved) =>
      isSaved ? "Quitar de guardadas" : "Guardar vacante",
    saved: "Guardada",
    save: "Guardar",
    preparing: "Preparando...",
    tailorAndApply: "Adaptar y postular",
    eligibilityHeading: "Elegibilidad",
    eligibilityFallback: (label) => `Estado de elegibilidad: ${label}`,
    whyMatchesHeading: "Por qué coincide con tu perfil",
    requirementsMetHeading: "Requisitos cumplidos",
    missingRequirementsHeading: "Requisitos faltantes",
    allSkillsMatch: "Todas las habilidades requeridas coinciden con tu perfil.",
    roleOverviewHeading: "Descripción del puesto",
    originalPosting: (source) => `Oferta original (${source})`,
    workModeLabels: {
      remote: "Remoto",
      hybrid: "Híbrido",
      "on-site": "Presencial",
      any: "Flexible",
    },
  },
};

const getEligibilityLabel = (
  status: JobWithFit["eligibilityStatus"],
  copy: FindJobsCopy,
) => {
  if (status === "eligible") return copy.eligible;
  if (status === "ineligible") return copy.ineligible;
  return copy.needsReview;
};

interface FindJobsWorkspaceProps {
  readonly initialJobs: JobWithFit[];
  readonly unverifiedClaimsCount?: number;
  readonly locale: string;
}

export const FindJobsWorkspace = ({
  initialJobs,
  unverifiedClaimsCount = 0,
  locale,
}: FindJobsWorkspaceProps) => {
  const router = useRouter();
  const [filters, setFilters] = useQueryStates(jobQueryParsers, {
    shallow: true,
    clearOnDefault: true,
  });

  const [jobs, setJobs] = useState<JobWithFit[]>(initialJobs);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [prevFilterSearch, setPrevFilterSearch] = useState(filters.search);
  const [inspectJob, setInspectJob] = useState<JobWithFit | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [preparingJobId, setPreparingJobId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resolvedLocale = resolveLocale(locale);
  const copy = FIND_JOBS_COPY[resolvedLocale];
  const isArabic = resolvedLocale === "ar";
  const hasMountedRef = useRef(false);
  const activeFetchControllerRef = useRef<AbortController | null>(null);
  const queryParams = buildJobsQueryParams(filters);
  const safeInspectSourceUrl = inspectJob
    ? getSafeExternalUrl(inspectJob.sourceUrl)
    : null;

  if (filters.search !== prevFilterSearch) {
    setPrevFilterSearch(filters.search);
    setSearchInput(filters.search);
  }

  const fetchFilteredJobs = async () => {
    if (activeFetchControllerRef.current) {
      activeFetchControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeFetchControllerRef.current = controller;
    setIsLoading(true);
    try {
      const nextJobs = await requestFilteredJobs(
        queryParams,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (nextJobs) {
        setJobs(nextJobs);
        setErrorMessage(null);
      } else {
        setErrorMessage(copy.refreshError);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setErrorMessage(copy.connectionError);
      }
    } finally {
      if (activeFetchControllerRef.current === controller) {
        activeFetchControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (activeFetchControllerRef.current) {
      activeFetchControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeFetchControllerRef.current = controller;
    const timer = setTimeout(() => {
      setIsLoading(true);
      void requestFilteredJobs(queryParams, controller.signal)
        .then((nextJobs) => {
          if (controller.signal.aborted) return null;
          if (nextJobs) {
            setJobs(nextJobs);
            setErrorMessage(null);
          } else {
            setErrorMessage(copy.filterError);
          }
          return null;
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          if (!controller.signal.aborted) {
            setErrorMessage(copy.filterError);
          }
        })
        .finally(() => {
          if (activeFetchControllerRef.current === controller) {
            activeFetchControllerRef.current = null;
            setIsLoading(false);
          }
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (activeFetchControllerRef.current === controller) {
        activeFetchControllerRef.current = null;
      }
    };
  }, [queryParams, copy.filterError, activeFetchControllerRef]);

  const handleSyncSources = async () => {
    setIsSyncing(true);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/nextjob/jobs/sync", { method: "POST" });
      if (res.ok) {
        const syncResult = (await res.json()) as {
          syncedSource: string;
          totalCatalogCount: number;
        };
        setBannerMessage(
          copy.syncSuccess(
            syncResult.syncedSource,
            syncResult.totalCatalogCount,
          ),
        );
        await fetchFilteredJobs();
      } else {
        setErrorMessage(copy.syncError);
      }
    } catch {
      setErrorMessage(copy.syncNetworkError);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleSave = async (jobId: string) => {
    setErrorMessage(null);
    try {
      const res = await fetch("/api/nextjob/jobs/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      if (res.ok) {
        await fetchFilteredJobs();
        setInspectJob((prev) =>
          prev?.id === jobId ? { ...prev, isSaved: !prev.isSaved } : prev,
        );
      } else {
        setErrorMessage(copy.saveError);
      }
    } catch {
      setErrorMessage(copy.saveNetworkError);
    }
  };

  const handlePrepareApplication = async (jobId: string) => {
    if (preparingJobId !== null) return;
    setPreparingJobId(jobId);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/nextjob/applications/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          language: resolvedLocale,
        }),
      });
      if (res.ok) {
        const result = (await res.json()) as {
          application?: { id: string };
        };
        const appId = result.application?.id;
        router.refresh();
        router.push(
          appId
            ? `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(appId)}`
            : pathsConfig.dashboard.user.applications,
        );
      } else if (res.status === 402) {
        setErrorMessage(copy.prepareQuotaError);
      } else {
        setErrorMessage(copy.prepareError);
      }
    } catch {
      setErrorMessage(copy.prepareNetworkError);
    } finally {
      setPreparingJobId(null);
    }
  };

  const handleResetFilters = () => {
    setSearchInput("");
    void setFilters({
      search: "",
      workMode: "all",
      eligibility: "all",
      savedOnly: false,
    });
  };

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.workMode !== "all" ||
    filters.eligibility !== "all" ||
    filters.savedOnly;

  return (
    <div className="flex w-full flex-col gap-6">
      {unverifiedClaimsCount > 0 && (
        <Alert variant="primary">
          <Icons.AlertCircle />
          <AlertTitle>{copy.updatesTitle}</AlertTitle>
          <AlertDescription className="flex w-full flex-wrap items-center justify-between gap-3">
            <span>{copy.updatesDesc(unverifiedClaimsCount)}</span>
            <Button
              size="sm"
              variant="outline"
              render={<TurboLink href={pathsConfig.dashboard.user.career} />}
            >
              {copy.reviewProfile}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <DashboardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardHeaderTitle>{copy.pageTitle}</DashboardHeaderTitle>
          <Badge variant="secondary" className="tabular-nums">
            {jobs.length}
          </Badge>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={isSyncing || preparingJobId !== null}
          onClick={handleSyncSources}
        >
          {isSyncing ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Icons.Globe2 data-icon="inline-start" />
          )}
          <span>{copy.refresh}</span>
        </Button>
      </DashboardHeader>

      {errorMessage && (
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
      )}

      {bannerMessage && (
        <Alert role="status">
          <Icons.Info />
          <AlertDescription className="flex w-full items-center justify-between gap-3">
            <span>{bannerMessage}</span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setBannerMessage(null)}
              aria-label={copy.dismiss}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Compact Top Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <InputGroup className="min-w-[220px] flex-1">
          <InputGroupAddon align="inline-start">
            <Icons.Search />
          </InputGroupAddon>
          <InputGroupInput
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              void setFilters({ search: val });
            }}
            placeholder={copy.searchPlaceholder}
          />
          {searchInput && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => {
                  setSearchInput("");
                  void setFilters({ search: "" });
                }}
                aria-label={copy.clearSearch}
              >
                <Icons.X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>

        <ToggleGroup
          variant="outline"
          size="sm"
          multiple={false}
          value={[filters.workMode]}
          onValueChange={(values) => {
            const next = values[0];
            if (next) void setFilters({ workMode: next });
          }}
        >
          <ToggleGroupItem value="all">{copy.filterAll}</ToggleGroupItem>
          <ToggleGroupItem value="remote">{copy.filterRemote}</ToggleGroupItem>
          <ToggleGroupItem value="hybrid">{copy.filterHybrid}</ToggleGroupItem>
          <ToggleGroupItem value="on-site">{copy.filterOnSite}</ToggleGroupItem>
        </ToggleGroup>

        <Toggle
          variant="outline"
          size="sm"
          pressed={filters.eligibility === "eligible"}
          onPressedChange={(pressed) =>
            void setFilters({ eligibility: pressed ? "eligible" : "all" })
          }
        >
          {copy.eligibleOnly}
        </Toggle>

        <Toggle
          variant="outline"
          size="sm"
          pressed={filters.savedOnly}
          onPressedChange={(pressed) => void setFilters({ savedOnly: pressed })}
        >
          <Icons.Bookmark data-icon="inline-start" />
          <span>{copy.savedFilter}</span>
        </Toggle>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
          >
            {copy.resetFilters}
          </Button>
        )}
      </div>

      {/* Single-Column Job Rows */}
      {jobs.length === 0 ? (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icons.Briefcase />
            </EmptyMedia>
            <EmptyTitle>{copy.emptyTitle}</EmptyTitle>
            <EmptyDescription>{copy.emptyDesc}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm" onClick={handleResetFilters}>
              {copy.resetFilters}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {jobs.map((job, index) => {
            const salary = formatCompactSalary(
              job.salaryMin,
              job.salaryMax,
              job.salaryCurrency,
            );
            const primaryReason = job.fitAnalysis.whyMatches[0];
            const isPreparing = preparingJobId === job.id;

            return (
              <BlurFade key={job.id} delay={Math.min(index * 0.04, 0.24)}>
                <Card className="relative overflow-hidden">
                  {job.overallScore >= 90 && (
                    <BorderBeam size={140} duration={9} />
                  )}
                  <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                    <div className="flex min-w-0 flex-col gap-1">
                      <CardTitle className="text-base">{job.title}</CardTitle>
                      <CardDescription>
                        {job.company} · {job.location}
                      </CardDescription>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                      <Badge
                        variant={getEligibilityBadgeVariant(
                          job.eligibilityStatus,
                        )}
                      >
                        {getEligibilityLabel(job.eligibilityStatus, copy)}
                      </Badge>
                      <CircularProgress
                        value={job.overallScore}
                        size={42}
                        strokeWidth={3.5}
                        aria-label={copy.matchScoreAria(job.overallScore)}
                        progressClassName={
                          job.overallScore >= 80
                            ? "text-success"
                            : "text-primary"
                        }
                        renderLabel={(v) => `${v}%`}
                      />
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary">
                        {copy.workModeLabels[job.workMode]}
                      </Badge>
                      <Badge variant="secondary" className="capitalize">
                        {job.employmentType.replace(/_/g, "-")}
                      </Badge>
                      {salary && (
                        <Badge
                          variant="outline"
                          className="font-mono tabular-nums"
                        >
                          {salary}
                        </Badge>
                      )}
                      {job.requiredExperienceYears !== null && (
                        <Badge variant="outline" className="tabular-nums">
                          {copy.yrsSuffix(job.requiredExperienceYears)}
                        </Badge>
                      )}
                    </div>

                    {primaryReason && (
                      <Trace>
                        <TraceLine>
                          <TraceIcon className="text-success">
                            <Icons.BadgeCheck />
                          </TraceIcon>
                          <TraceTitle>{primaryReason}</TraceTitle>
                        </TraceLine>
                      </Trace>
                    )}
                  </CardContent>

                  <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setInspectJob(job)}
                      >
                        {copy.whyThisFits}
                      </Button>
                      <Toggle
                        size="sm"
                        variant="outline"
                        pressed={job.isSaved}
                        onPressedChange={() => void handleToggleSave(job.id)}
                        aria-label={copy.saveAria(job.isSaved)}
                      >
                        <Icons.Bookmark
                          data-icon="inline-start"
                          className={job.isSaved ? "fill-current" : undefined}
                        />
                        <span>{job.isSaved ? copy.saved : copy.save}</span>
                      </Toggle>
                    </div>

                    <Button
                      size="sm"
                      disabled={
                        preparingJobId !== null ||
                        isLoading ||
                        isSyncing ||
                        job.status === "expired"
                      }
                      onClick={() => void handlePrepareApplication(job.id)}
                    >
                      {isPreparing && <Spinner data-icon="inline-start" />}
                      <span>
                        {isPreparing ? copy.preparing : copy.tailorAndApply}
                      </span>
                      {!isPreparing && (
                        <Icons.ArrowRight
                          data-icon="inline-end"
                          className="rtl:rotate-180"
                        />
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              </BlurFade>
            );
          })}
        </div>
      )}

      {/* Fit Breakdown Sheet */}
      <Sheet
        open={Boolean(inspectJob)}
        onOpenChange={(open) => {
          if (!open) setInspectJob(null);
        }}
      >
        <SheetContent
          side={isArabic ? "left" : "right"}
          className="w-full overflow-y-auto sm:max-w-lg"
        >
          {inspectJob && (
            <>
              <SheetHeader>
                <div className="flex items-start justify-between gap-3 pe-6">
                  <div className="flex flex-col gap-1">
                    <SheetTitle>{inspectJob.title}</SheetTitle>
                    <SheetDescription>
                      {inspectJob.company} · {inspectJob.location} ·{" "}
                      {copy.workModeLabels[inspectJob.workMode]}
                    </SheetDescription>
                  </div>
                  <CircularProgress
                    value={inspectJob.overallScore}
                    size={46}
                    strokeWidth={4}
                    aria-label={copy.matchScoreAria(inspectJob.overallScore)}
                    progressClassName={
                      inspectJob.overallScore >= 80
                        ? "text-success"
                        : "text-primary"
                    }
                    renderLabel={(v) => `${v}%`}
                  />
                </div>
              </SheetHeader>

              <div className="flex flex-col gap-4 px-4">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                    <CardTitle className="text-sm">
                      {copy.eligibilityHeading}
                    </CardTitle>
                    <Badge
                      variant={getEligibilityBadgeVariant(
                        inspectJob.eligibilityStatus,
                      )}
                    >
                      {getEligibilityLabel(inspectJob.eligibilityStatus, copy)}
                    </Badge>
                  </CardHeader>
                  <CardContent className="text-muted-foreground text-xs leading-relaxed">
                    {(inspectJob.eligibilityStatus === "ineligible"
                      ? inspectJob.fitAnalysis.applicationProcess.blockingReasons.join(
                          "; ",
                        )
                      : inspectJob.eligibilityStatus === "unknown"
                        ? inspectJob.fitAnalysis.applicationProcess.unknownReasons.join(
                            "; ",
                          )
                        : inspectJob.fitAnalysis.whyMatches[0]) ||
                      inspectJob.fitAnalysis.whyMatches[0] ||
                      inspectJob.fitAnalysis.applicationProcess.blockingReasons.join(
                        "; ",
                      ) ||
                      inspectJob.fitAnalysis.applicationProcess.unknownReasons.join(
                        "; ",
                      ) ||
                      copy.eligibilityFallback(
                        getEligibilityLabel(inspectJob.eligibilityStatus, copy),
                      )}
                  </CardContent>
                </Card>

                {inspectJob.fitAnalysis.whyMatches.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        {copy.whyMatchesHeading}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs">
                      <Trace>
                        {inspectJob.fitAnalysis.whyMatches.map(
                          (reason, idx) => (
                            <TraceLine key={idx} className="text-xs">
                              <TraceIcon className="text-success">
                                <Icons.BadgeCheck />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {reason}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    </CardContent>
                  </Card>
                )}

                {inspectJob.fitAnalysis.requirementsMet.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        {copy.requirementsMetHeading}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs">
                      <Trace>
                        {inspectJob.fitAnalysis.requirementsMet.map(
                          (req, idx) => (
                            <TraceLine key={idx} className="text-xs">
                              <TraceIcon className="text-primary">
                                <Icons.CheckCircle2 />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {req}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      {copy.missingRequirementsHeading}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs">
                    {inspectJob.fitAnalysis.missingRequired.length === 0 ? (
                      <Trace>
                        <TraceLine className="text-xs">
                          <TraceIcon className="text-success">
                            <Icons.CheckCircle2 />
                          </TraceIcon>
                          <TraceTitle className="overflow-visible whitespace-normal">
                            {copy.allSkillsMatch}
                          </TraceTitle>
                        </TraceLine>
                      </Trace>
                    ) : (
                      <Trace>
                        {inspectJob.fitAnalysis.missingRequired.map(
                          (gap, idx) => (
                            <TraceLine
                              key={idx}
                              status="error"
                              className="text-xs"
                            >
                              <TraceIcon>
                                <Icons.AlertCircle />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible whitespace-normal">
                                {gap}
                              </TraceTitle>
                            </TraceLine>
                          ),
                        )}
                      </Trace>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      {copy.roleOverviewHeading}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 text-xs">
                    <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                      {inspectJob.description}
                    </p>
                    {safeInspectSourceUrl && (
                      <a
                        href={safeInspectSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground inline-flex w-fit items-center gap-1 pt-1 font-medium hover:underline"
                      >
                        <span>
                          {copy.originalPosting(inspectJob.sourceName)}
                        </span>
                        <Icons.ArrowUpRight className="size-3" />
                      </a>
                    )}
                  </CardContent>
                </Card>
              </div>

              <SheetFooter className="flex-row gap-2 border-t">
                <Button
                  className="flex-1"
                  disabled={
                    preparingJobId !== null ||
                    isLoading ||
                    isSyncing ||
                    inspectJob.status === "expired"
                  }
                  onClick={() => {
                    void handlePrepareApplication(inspectJob.id);
                  }}
                >
                  {preparingJobId === inspectJob.id && (
                    <Spinner data-icon="inline-start" />
                  )}
                  <span>
                    {preparingJobId === inspectJob.id
                      ? copy.preparing
                      : copy.tailorAndApply}
                  </span>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleToggleSave(inspectJob.id)}
                >
                  {inspectJob.isSaved && (
                    <Icons.Check data-icon="inline-start" />
                  )}
                  <span>{inspectJob.isSaved ? copy.saved : copy.save}</span>
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

export const FindJobsWorkspaceSkeleton = () => {
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-8 w-24" />
      </div>

      <div className="flex flex-wrap gap-2.5">
        <Skeleton className="h-9 min-w-[220px] flex-1" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-8 w-28" />
      </div>

      <div className="flex flex-col gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row justify-between gap-3 space-y-0">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-3.5 w-36" />
              </div>
              <Skeleton className="h-6 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-4 w-full" />
            </CardContent>
            <CardFooter className="flex justify-between border-t pt-4">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-8 w-32" />
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
};
