"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { toast } from "@workspace/ui-web/toast";

import {
  ConsentRequiredError,
  throwIfConsentRequired,
} from "~/lib/api/consent-required";
import {
  DashboardHeader,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

import { CareerImportPanel } from "./career/career-import-panel";
import { ClaimsLedger } from "./career/claims-ledger";
import { ContactDetailsCard } from "./career/contact-details-card";
import { GuestHandoffCard, useGuestHandoff } from "./career/guest-handoff-card";
import { ReusableAnswersCard } from "./career/reusable-answers-card";
import { WorkPreferencesForm } from "./career/work-preferences-form";
import { InlineNotice } from "./inline-notice";
import { InsightsDisclosure } from "./insights-disclosure";

import type {
  CareerClaimItem,
  CareerPreferences,
  CareerWorkspaceData,
  ClaimActionPayload,
} from "./career/types";

// recharts is a large client bundle: loaded on demand, with a skeleton.
const ClaimsChart = dynamic(
  () => import("./charts/claims-chart").then((m) => m.ClaimsChart),
  {
    loading: () => <Skeleton className="h-48 w-full rounded-md" />,
  },
);

interface MyCareerWorkspaceProps {
  readonly initialData: CareerWorkspaceData;
}

const CAREER_QUERY_KEY = ["nextjob", "career", "workspace"] as const;

export function MyCareerWorkspace({ initialData }: MyCareerWorkspaceProps) {
  const router = useRouter();
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessageState, setErrorMessage] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAddClaimOpen, setIsAddClaimOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const guestHandoff = useGuestHandoff({
    onOpenImport: () => setIsImportOpen(true),
    onJobSaved: (title, isDuplicate) => {
      setErrorMessage(null);
      toast.add({
        title: t(
          isDuplicate
            ? "nextjob.career.guestHandoff.jobAlreadySaved"
            : "nextjob.career.guestHandoff.jobSaved",
          { title },
        ),
        type: "success",
      });
    },
    onError: (message) => {
      setStatusMessage(null);
      setErrorMessage(message);
    },
  });

  const careerQuery = useQuery({
    queryKey: CAREER_QUERY_KEY,
    queryFn: async () => {
      const response = await fetch("/api/nextjob/career", {
        cache: "no-store",
      });
      await throwIfConsentRequired(response);
      if (!response.ok) {
        throw new Error("career-fetch-failed");
      }
      return (await response.json()) as CareerWorkspaceData;
    },
    initialData: initialData,
    refetchOnMount: "always",
    retry: false,
  });

  const data = careerQuery.data ?? initialData;
  // Background-refetch failure keeps stale data but must not stay silent —
  // parity with the find-jobs workspace's derived error banner.
  // A consent refusal is explained by the dashboard's own notice.
  const queryErrorMessage =
    careerQuery.isError && !(careerQuery.error instanceof ConsentRequiredError)
      ? t("nextjob.career.workspace.refreshFailed")
      : null;
  const errorMessage = errorMessageState ?? queryErrorMessage;

  async function refreshWorkspace() {
    await queryClient.invalidateQueries({ queryKey: ["nextjob", "career"] });
    router.refresh();
  }

  const verifyClaimMutation = useMutation({
    mutationFn: async (payload: ClaimActionPayload) => {
      const response = await fetch("/api/nextjob/career/claims/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error("claim-verify-failed");
      }
      return (await response.json()) as { claim: CareerClaimItem };
    },
    onSuccess: (result) => {
      queryClient.setQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY, (old) => {
        if (!old) return old;
        const claims = old.claims.map((claim) =>
          claim.id === result.claim.id ? result.claim : claim,
        );
        // Server mirrors a verified summary claim into the profile.
        const profile =
          result.claim.category === "summary" &&
          result.claim.verificationStatus === "verified"
            ? {
                ...old.profile,
                headline: result.claim.title,
                summary: result.claim.description,
              }
            : old.profile;
        return { ...old, claims, profile };
      });
      // The "edit" action also archives the conflicting claim server-side;
      // the background refetch reconciles that counterpart.
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "career"] });
      router.refresh();
      setStatusMessage(t("nextjob.career.workspace.profileUpdated"));
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof TypeError
          ? t("nextjob.career.workspace.updateNetworkError")
          : t("nextjob.career.workspace.updateFailed"),
      );
    },
  });

  const createManualClaimMutation = useMutation({
    mutationFn: async (payload: {
      category: CareerClaimItem["category"];
      title: string;
      organization?: string;
      location?: string;
      startDate?: string;
      endDate?: string;
      description: string;
      skills: string[];
    }) => {
      const response = await fetch("/api/nextjob/career/claims/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error("claim-create-failed");
      }
      return (await response.json()) as { claim: CareerClaimItem };
    },
    onSuccess: (result) => {
      queryClient.setQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY, (old) =>
        old ? { ...old, claims: [result.claim, ...old.claims] } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "career"] });
      router.refresh();
      setStatusMessage(t("nextjob.career.workspace.experienceAdded"));
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof TypeError
          ? t("nextjob.career.workspace.addNetworkError")
          : t("nextjob.career.workspace.addFailed"),
      );
    },
  });

  // Preferences save optimistically applies the user's typed values, then
  // reconciles with the server's enforced defaults.
  const savePreferencesMutation = useMutation({
    mutationFn: async (next: CareerPreferences) => {
      const response = await fetch("/api/nextjob/career/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        throw new Error("prefs-save-failed");
      }
      return (await response.json()) as CareerPreferences;
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: CAREER_QUERY_KEY });
      const previous =
        queryClient.getQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY);
      queryClient.setQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY, (old) =>
        old ? { ...old, preferences: next } : old,
      );
      return { previous };
    },
    onError: (error, _next, context) => {
      if (context?.previous) {
        queryClient.setQueryData(CAREER_QUERY_KEY, context.previous);
      }
      setErrorMessage(
        error instanceof TypeError
          ? t("nextjob.career.workspace.prefsNetworkError")
          : t("nextjob.career.workspace.prefsSaveFailed"),
      );
    },
    onSuccess: (enforced) => {
      queryClient.setQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY, (old) =>
        old ? { ...old, preferences: enforced } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "career"] });
      router.refresh();
      setStatusMessage(t("nextjob.career.workspace.prefsSaved"));
    },
  });

  const resetPreferencesMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/nextjob/career/preferences/reset", {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error("prefs-reset-failed");
      }
      return (await response.json()) as CareerPreferences;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: CAREER_QUERY_KEY });
      const previous =
        queryClient.getQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY);
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(CAREER_QUERY_KEY, context.previous);
      }
      toast.add({
        title: t("nextjob.career.workspace.prefsResetFailed"),
        type: "error",
      });
    },
    onSuccess: (defaults) => {
      queryClient.setQueryData<CareerWorkspaceData>(CAREER_QUERY_KEY, (old) =>
        old ? { ...old, preferences: defaults } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["nextjob", "career"] });
      router.refresh();
      toast.add({
        title: t("nextjob.career.workspace.prefsReset"),
        type: "success",
      });
    },
  });

  async function handleVerifyAction(
    payload: ClaimActionPayload,
  ): Promise<boolean> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await verifyClaimMutation.mutateAsync(payload);
      return true;
    } catch {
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
      await createManualClaimMutation.mutateAsync(payload);
      return true;
    } catch {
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
        setErrorMessage(t("nextjob.career.workspace.exportFailed"));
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
      setErrorMessage(t("nextjob.career.workspace.exportFailed"));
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
      await savePreferencesMutation.mutateAsync(next);
      return true;
    } catch {
      return false;
    }
  }

  async function handleResetPreferences(): Promise<CareerPreferences | null> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      return await resetPreferencesMutation.mutateAsync();
    } catch {
      return null;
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
            <DashboardHeaderTitle>
              {t("nextjob.career.workspace.title")}
            </DashboardHeaderTitle>
            {pendingCount > 0 && (
              <Badge variant="warning" className="tabular-nums">
                {t("nextjob.career.workspace.needsReviewCount", {
                  count: pendingCount,
                })}
              </Badge>
            )}
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
            {data.profile.headline ? (
              <span>{data.profile.headline}</span>
            ) : null}
            <span>
              {t("nextjob.career.workspace.yrsExperience", {
                years: data.profile.yearsOfExperience,
              })}
            </span>
            <span>
              {t("nextjob.career.workspace.verifiedItems", {
                count: verifiedCount,
              })}
            </span>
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
            {t("nextjob.career.workspace.exportJsonResume")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsImportOpen(true)}
          >
            <Icons.FileText data-icon="inline-start" />
            {t("nextjob.career.workspace.importResume")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsAddClaimOpen(true)}
          >
            <Icons.Plus data-icon="inline-start" />
            {t("nextjob.career.workspace.addExperience")}
          </Button>
        </div>
      </DashboardHeader>

      {errorMessage ? (
        <InlineNotice
          tone="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
          dismissLabel={t("nextjob.career.workspace.dismissError")}
        />
      ) : null}

      {statusMessage ? (
        <InlineNotice
          tone="success"
          message={statusMessage}
          onDismiss={() => setStatusMessage(null)}
          dismissLabel={t("nextjob.career.workspace.dismissNotice")}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          {guestHandoff.draft ? (
            <GuestHandoffCard
              draft={guestHandoff.draft}
              jobTitle={guestHandoff.jobTitle}
              isSavingJob={guestHandoff.isSavingJob}
              onStartImport={guestHandoff.startImport}
              onRetrySaveJob={() => void guestHandoff.retrySaveJob()}
              onDiscard={guestHandoff.discard}
            />
          ) : null}
          <CareerImportPanel
            importPrefill={guestHandoff.prefill}
            onImported={guestHandoff.handleImported}
            isImportOpen={isImportOpen}
            onImportOpenChange={setIsImportOpen}
            onSuccessMessage={(message) => {
              setErrorMessage(null);
              // Import confirmations are toasts.
              toast.add({ title: message, type: "success" });
            }}
            onErrorMessage={(message) => {
              setStatusMessage(null);
              setErrorMessage(message);
            }}
            onRefresh={refreshWorkspace}
          />

          <ClaimsLedger
            claims={data.claims}
            isAddClaimOpen={isAddClaimOpen}
            onAddClaimOpenChange={setIsAddClaimOpen}
            onVerifyAction={handleVerifyAction}
            onCreateManualClaim={handleCreateManualClaim}
          />
          {/* Summary only: collapsed below the claims, which are the work. */}
          <InsightsDisclosure
            showLabel={t("nextjob.insights.show")}
            hideLabel={t("nextjob.insights.hide")}
          >
            <ClaimsChart
              counts={{
                verified: data.claims.filter(
                  (c) => c.verificationStatus === "verified",
                ).length,
                pending_review: data.claims.filter(
                  (c) => c.verificationStatus === "pending_review",
                ).length,
                unverified: data.claims.filter(
                  (c) => c.verificationStatus === "unverified",
                ).length,
                disputed: data.claims.filter(
                  (c) => c.verificationStatus === "disputed",
                ).length,
                rejected: data.claims.filter(
                  (c) => c.verificationStatus === "rejected",
                ).length,
                archived: data.claims.filter(
                  (c) => c.verificationStatus === "archived",
                ).length,
              }}
              completeness={data.profile.completenessScore}
            />
          </InsightsDisclosure>
        </div>

        <aside className="flex flex-col gap-6 lg:col-span-4">
          <WorkPreferencesForm
            preferences={data.preferences}
            onSavePreferences={handleSavePreferences}
            onResetPreferences={handleResetPreferences}
          />
          <ContactDetailsCard
            contact={data.profile.contact}
            onChanged={refreshWorkspace}
          />
          <ReusableAnswersCard
            answers={data.reusableAnswers}
            onChanged={refreshWorkspace}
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
          <div className="divide-y rounded-xl border">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="flex flex-col gap-2 px-4 py-4 sm:px-5">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-12 w-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-4">
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
