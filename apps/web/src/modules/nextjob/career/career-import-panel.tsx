"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Card, CardContent } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui-web/input-group";
import { Spinner } from "@workspace/ui-web/spinner";

import type { CareerImportPrefill } from "./career-import-dialog";

const CareerImportDialog = dynamic(
  () => import("./career-import-dialog").then((m) => m.CareerImportDialog),
  {
    loading: () => (
      <div className="flex justify-center py-8">
        <Spinner className="size-5" />
      </div>
    ),
  },
);

const IMPORT_PREFIX = "nextjob.career.import";

interface CareerImportPanelProps {
  readonly isImportOpen: boolean;
  readonly onImportOpenChange: (open: boolean) => void;
  readonly onSuccessMessage: (message: string) => void;
  readonly onErrorMessage: (message: string) => void;
  readonly onRefresh: () => Promise<void>;
  readonly importPrefill?: CareerImportPrefill | null;
  readonly onImported?: (prefillId: string | null) => void;
}

export function CareerImportPanel({
  isImportOpen,
  onImportOpenChange,
  onSuccessMessage,
  onErrorMessage,
  onRefresh,
  importPrefill = null,
  onImported,
}: CareerImportPanelProps) {
  const { t } = useTranslation("dashboard");
  const [prompt, setPrompt] = useState("");
  const [isProposing, setIsProposing] = useState(false);

  // Load the import modal's chunk on first open, then keep it mounted so
  // Radix can play the exit animation on subsequent closes. Derived during
  // render (guarded) instead of an effect.
  const [hasOpenedImport, setHasOpenedImport] = useState(isImportOpen);
  if (isImportOpen && !hasOpenedImport) {
    setHasOpenedImport(true);
  }

  const quickSuggestions = [
    t(`${IMPORT_PREFIX}.quickSuggestion1`),
    t(`${IMPORT_PREFIX}.quickSuggestion2`),
    t(`${IMPORT_PREFIX}.quickSuggestion3`),
  ];

  async function handleProposeFact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      onErrorMessage(t(`${IMPORT_PREFIX}.minCharsError`));
      return;
    }

    setIsProposing(true);
    try {
      const response = await fetch("/api/nextjob/career/conversational", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      if (!response.ok) {
        throw new Error(t(`${IMPORT_PREFIX}.addUpdateError`));
      }

      const payload = (await response.json()) as {
        proposedClaim?: { title?: string };
      };
      await onRefresh();
      setPrompt("");
      // Written here, in the reader's language, from the proposal itself.
      const title = payload.proposedClaim?.title;
      onSuccessMessage(
        title
          ? t(`${IMPORT_PREFIX}.proposalCreated`, { title })
          : t(`${IMPORT_PREFIX}.addedNeedsReviewFallback`),
      );
    } catch (error) {
      onErrorMessage(
        error instanceof Error
          ? error.message
          : t(`${IMPORT_PREFIX}.addUpdateError`),
      );
    } finally {
      setIsProposing(false);
    }
  }

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <form onSubmit={handleProposeFact}>
            <InputGroup>
              <InputGroupInput
                aria-label={t(`${IMPORT_PREFIX}.quickAddAria`)}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder={t(`${IMPORT_PREFIX}.quickAddPlaceholder`)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={isProposing}
                >
                  {isProposing && <Spinner data-icon="inline-start" />}
                  <span>
                    {isProposing
                      ? t(`${IMPORT_PREFIX}.adding`)
                      : t(`${IMPORT_PREFIX}.add`)}
                  </span>
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickSuggestions.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="secondary"
                size="xs"
                // Long translations wrap instead of widening the page.
                className="h-auto max-w-full py-1 text-start whitespace-normal"
                onClick={() => setPrompt(suggestion)}
              >
                <Icons.Plus data-icon="inline-start" />
                <span>{suggestion}</span>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {hasOpenedImport ? (
        <CareerImportDialog
          isImportOpen={isImportOpen}
          onImportOpenChange={onImportOpenChange}
          onSuccessMessage={onSuccessMessage}
          onRefresh={onRefresh}
          prefill={importPrefill}
          onImported={onImported}
        />
      ) : null}
    </>
  );
}
