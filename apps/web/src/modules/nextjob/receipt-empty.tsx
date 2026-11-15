import { cn } from "@workspace/ui";

/**
 * Branded empty-state illustration: an ink line-art receipt (perforated edge,
 * evidence lines) stamped with a brass seal. Fully token-driven — strokes
 * inherit `currentColor` from the muted foreground text color, and the seal
 * picks up `text-primary` (deep ink theme accent) so it adapts to light/dark
 * mode without any hardcoded colors.
 */
interface ReceiptEmptyProps {
  readonly className?: string;
  /** Rendered square size in px. */
  readonly size?: number;
}

export const ReceiptEmpty = ({ className, size = 88 }: ReceiptEmptyProps) => {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      className={cn("text-foreground/30", className)}
    >
      {/* Back sheet peeking out behind the receipt */}
      <rect
        x="40"
        y="14"
        width="56"
        height="64"
        rx="4"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        opacity="0.55"
      />

      {/* Receipt body: rounded top, perforated bottom edge */}
      <path
        d="M34 20 H86 A4 4 0 0 1 90 24 V90 L85 95 L80 90 L75 95 L70 90 L65 95 L60 90 L55 95 L50 90 L45 95 L40 90 L35 95 L30 90 V24 A4 4 0 0 1 34 20 Z"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Evidence lines */}
      <g
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.75"
      >
        <path d="M38 34 H72" />
      </g>
      <g
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.55"
      >
        <path d="M38 44 H82" />
        <path d="M38 52 H78" />
        <path d="M38 60 H82" />
      </g>

      {/* Brass seal stamped in the lower area of the receipt */}
      <g className="text-primary">
        <circle
          cx="76"
          cy="79"
          r="11.5"
          stroke="currentColor"
          strokeWidth="2.5"
        />
        <circle cx="76" cy="79" r="4" fill="currentColor" />
      </g>
    </svg>
  );
};
