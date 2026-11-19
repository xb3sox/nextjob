"use client";

import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import type { ReactNode } from "react";

type NoticeTone = "error" | "success" | "info";

interface InlineNoticeProps {
  readonly tone: NoticeTone;
  readonly message: ReactNode;
  /** Shown as an icon button labelled `dismissLabel`; omit when the notice clears itself. */
  readonly onDismiss?: () => void;
  readonly dismissLabel?: string;
  /** Extra actions beside the message (for example an upgrade link). */
  readonly actions?: ReactNode;
}

/**
 * The workspaces' dismissible notice. Errors are announced at once
 * (role="alert"); results and information politely (role="status").
 */
const TONES = {
  error: { variant: "destructive", role: "alert", Icon: Icons.AlertCircle },
  success: { variant: "success", role: "status", Icon: Icons.CheckCircle2 },
  info: { variant: "default", role: "status", Icon: Icons.Info },
} as const;

export const InlineNotice = ({
  tone,
  message,
  onDismiss,
  dismissLabel,
  actions,
}: InlineNoticeProps) => {
  const { variant, role, Icon } = TONES[tone];
  return (
    <Alert variant={variant} role={role}>
      <Icon />
      <AlertDescription className="flex w-full items-center justify-between gap-3">
        <span>{message}</span>
        {actions || onDismiss ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            {onDismiss ? (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={onDismiss}
                aria-label={dismissLabel}
              >
                <Icons.X />
              </Button>
            ) : null}
          </div>
        ) : null}
      </AlertDescription>
    </Alert>
  );
};
