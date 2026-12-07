"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Spinner } from "@workspace/ui-web/spinner";

import { authClient } from "~/lib/auth/client";
import {
  clearGuestHandoff,
  deriveGuestJobTitle,
  getHandoffStorage,
  guestJobCaptureUrl,
  isGuestHandoffForAccount,
  markGuestHandoffCvImported,
  parseGuestHandoff,
  readGuestHandoff,
  readGuestHandoffRaw,
  subscribeGuestHandoff,
} from "~/lib/guest-handoff";

import type { CareerImportPrefill } from "./career-import-dialog";
import type { GuestHandoff } from "~/lib/guest-handoff";

const PREFIX = "nextjob.career.guestHandoff";

// The capture endpoint's limit; the guest preview accepts the same length.
const MAX_JOB_TEXT_LENGTH = 20000;

const readStoredDraft = (): string | null => {
  const storage = getHandoffStorage();
  return storage ? readGuestHandoffRaw(storage) : null;
};

interface UseGuestHandoffOptions {
  readonly onOpenImport: () => void;
  readonly onJobSaved: (title: string, isDuplicate: boolean) => void;
  readonly onError: (message: string) => void;
}

/**
 * The draft a guest chose to keep from the preview, and the two confirmed
 * steps that save it: import the CV through the import dialog (where the
 * candidate reviews it), then save the matching job. Nothing is sent before
 * the candidate confirms the import.
 */
export function useGuestHandoff({
  onOpenImport,
  onJobSaved,
  onError,
}: UseGuestHandoffOptions) {
  const { t } = useTranslation("dashboard");
  // The server snapshot is null, so the server render never shows a draft.
  const raw = useSyncExternalStore(
    subscribeGuestHandoff,
    readStoredDraft,
    () => null,
  );
  const storedDraft = parseGuestHandoff(raw);
  const session = authClient.useSession();
  const accountCreatedAt = session.data?.user.createdAt
    ? new Date(session.data.user.createdAt).getTime()
    : null;
  const isOtherAccount =
    storedDraft !== null &&
    accountCreatedAt !== null &&
    !isGuestHandoffForAccount(storedDraft, accountCreatedAt);
  // Offered only once the session confirms this is the account that signed
  // up after the preview.
  const draft =
    storedDraft !== null && accountCreatedAt !== null && !isOtherAccount
      ? storedDraft
      : null;
  const [prefill, setPrefill] = useState<CareerImportPrefill | null>(null);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const prefillCountRef = useRef(0);
  const isSavingRef = useRef(false);

  // Reading removes an expired or malformed draft from this device; a draft
  // left by someone else on a shared browser is removed unseen.
  useEffect(() => {
    const storage = getHandoffStorage();
    if (!storage) return;
    if (isOtherAccount) clearGuestHandoff(storage);
    else readGuestHandoff(storage);
  }, [isOtherAccount]);

  const jobTitle = draft
    ? (deriveGuestJobTitle(draft.jobDescription) ?? t(`${PREFIX}.untitledJob`))
    : "";

  function startImport() {
    if (!draft) return;
    prefillCountRef.current += 1;
    setPrefill({
      id: `${draft.id}:${prefillCountRef.current}`,
      content: draft.resumeText,
      fileName: t(`${PREFIX}.fileName`),
    });
    onOpenImport();
  }

  function discard() {
    const storage = getHandoffStorage();
    if (storage) clearGuestHandoff(storage);
    setPrefill(null);
  }

  async function saveJob(current: GuestHandoff) {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSavingJob(true);
    try {
      const title = deriveGuestJobTitle(current.jobDescription) ?? jobTitle;
      const response = await fetch("/api/nextjob/jobs/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: await guestJobCaptureUrl(
            window.location.origin,
            current.jobDescription,
          ),
          title,
          text: current.jobDescription.slice(0, MAX_JOB_TEXT_LENGTH),
        }),
      });
      if (!response.ok) {
        onError(
          t(
            response.status === 429
              ? `${PREFIX}.rateLimited`
              : `${PREFIX}.saveJobFailed`,
          ),
        );
        return;
      }
      const result = (await response.json()) as { isDuplicate?: boolean };
      // Used: the draft leaves this device.
      const storage = getHandoffStorage();
      if (storage) clearGuestHandoff(storage);
      setPrefill(null);
      // A match on an existing listing is said plainly, not as a new save.
      onJobSaved(title, result.isDuplicate === true);
    } catch {
      onError(t(`${PREFIX}.saveJobFailed`));
    } finally {
      isSavingRef.current = false;
      setIsSavingJob(false);
    }
  }

  /** The import dialog confirmed an import; continue only if it was ours. */
  function handleImported(prefillId: string | null) {
    if (!draft || prefillId === null || prefillId !== prefill?.id) return;
    const storage = getHandoffStorage();
    if (storage) markGuestHandoffCvImported(storage, draft.id);
    void saveJob(draft);
  }

  return {
    draft,
    jobTitle,
    prefill,
    isSavingJob,
    startImport,
    discard,
    retrySaveJob: () => (draft ? saveJob(draft) : Promise.resolve()),
    handleImported,
  };
}

interface GuestHandoffCardProps {
  readonly draft: GuestHandoff;
  readonly jobTitle: string;
  readonly isSavingJob: boolean;
  readonly onStartImport: () => void;
  readonly onRetrySaveJob: () => void;
  readonly onDiscard: () => void;
}

export function GuestHandoffCard({
  draft,
  jobTitle,
  isSavingJob,
  onStartImport,
  onRetrySaveJob,
  onDiscard,
}: GuestHandoffCardProps) {
  const { t } = useTranslation("dashboard");
  const isCvImported = draft.cvImportedAt !== null;

  return (
    <Card aria-labelledby="guest-handoff-title">
      <CardHeader>
        <CardTitle id="guest-handoff-title">{t(`${PREFIX}.title`)}</CardTitle>
        <CardDescription>
          {t(
            isCvImported
              ? `${PREFIX}.descriptionJobPending`
              : `${PREFIX}.description`,
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-medium">
            {t(`${PREFIX}.jobLabel`)}
          </p>
          <p className="text-sm font-semibold">{jobTitle}</p>
          <p className="text-muted-foreground line-clamp-3 text-sm whitespace-pre-line">
            {draft.jobDescription}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-medium">
            {t(`${PREFIX}.cvLabel`)}
          </p>
          <p className="text-muted-foreground line-clamp-3 text-sm whitespace-pre-line">
            {draft.resumeText}
          </p>
        </div>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {isCvImported ? (
          <Button
            type="button"
            size="sm"
            disabled={isSavingJob}
            onClick={onRetrySaveJob}
          >
            {isSavingJob && <Spinner data-icon="inline-start" />}
            <span>{t(`${PREFIX}.saveJob`)}</span>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={isSavingJob}
            onClick={onStartImport}
          >
            {isSavingJob && <Spinner data-icon="inline-start" />}
            <span>{t(`${PREFIX}.review`)}</span>
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isSavingJob}
          onClick={onDiscard}
        >
          {t(`${PREFIX}.discard`)}
        </Button>
      </CardFooter>
    </Card>
  );
}
