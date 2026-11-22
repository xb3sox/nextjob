"use client";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { useCopy } from "~/modules/common/hooks/use-copy";

const KEY_PREFIX = "nextjob.applications.workspace";

interface ReceiptHashCopyProps {
  /** The full digest. The badge shows only its start; this copies all of it. */
  readonly hash: string;
}

/**
 * The full receipt hash used to live only in a hover tooltip on a badge that
 * keyboard and touch users cannot reach. This is the way to get it: a real
 * button that copies the whole digest and tells a screen reader it did.
 */
export function ReceiptHashCopy({ hash }: ReceiptHashCopyProps) {
  const { t } = useTranslation("dashboard");
  const { copied, copy } = useCopy();

  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        onClick={() => void copy(hash)}
      >
        {copied ? (
          <Icons.Check data-icon="inline-start" />
        ) : (
          <Icons.Copy data-icon="inline-start" />
        )}
        <span>
          {t(
            `${KEY_PREFIX}.${copied ? "receiptHashCopied" : "copyReceiptHash"}`,
          )}
        </span>
      </Button>
      <span role="status" className="sr-only">
        {copied ? t(`${KEY_PREFIX}.receiptHashCopied`) : ""}
      </span>
    </>
  );
}
