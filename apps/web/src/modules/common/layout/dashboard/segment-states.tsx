"use client";

import { useEffect } from "react";

import { useTranslation } from "@workspace/i18n";
import { captureException } from "@workspace/monitoring-web";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { visibleErrorDetails } from "~/lib/error-details";

interface SegmentErrorProps {
  readonly error: Error & { digest?: string };
  readonly retry: () => void;
}

/**
 * A page inside the dashboard or admin failed. Shown in the page area, so
 * the sidebar and header stay and the candidate can retry or go elsewhere,
 * instead of the whole app being replaced by the root error page.
 */
export const SegmentError = ({ error, retry }: SegmentErrorProps) => {
  const { t } = useTranslation("common");

  useEffect(() => {
    captureException(error);
  }, [error]);

  const details = visibleErrorDetails(
    error,
    process.env.NODE_ENV === "development",
  );

  return (
    <section
      role="alert"
      className="border-border flex flex-col items-start gap-4 rounded-lg border p-6"
    >
      <div className="flex items-start gap-3">
        <Icons.AlertCircle
          className="text-destructive mt-0.5 size-5 shrink-0"
          aria-hidden
        />
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">{t("error.general")}</h1>
          <p className="text-muted-foreground text-sm text-pretty">
            {details.message ?? t("error.apologies")}
          </p>
          {details.digest ? (
            <code className="bg-muted text-muted-foreground mt-1 w-fit rounded-sm px-1.5 py-0.5 text-xs">
              {details.digest}
            </code>
          ) : null}
        </div>
      </div>
      <Button onClick={retry}>{t("tryAgain")}</Button>
    </section>
  );
};

/**
 * Shown while a dashboard or admin page loads: a header and content blocks
 * at the size the pages use, so the layout does not jump when they arrive.
 */
export const SegmentLoading = () => {
  const { t } = useTranslation("common");
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-32 w-full rounded-lg" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    </div>
  );
};
