import { cn } from "@workspace/ui";

interface SealMarkProps {
  className?: string;
}

/**
 * The "Verified Ledger" brass seal: double ring, N ledger glyph, and four
 * corner dots. Purely decorative; color follows the current text color
 * (`text-brass dark:text-brass-bright` carries the brass accent).
 */
export const SealMark = ({ className }: SealMarkProps) => (
  <svg
    aria-hidden
    viewBox="0 0 48 48"
    fill="none"
    className={cn("shrink-0", className)}
  >
    <circle cx="24" cy="24" r="16.5" stroke="currentColor" strokeWidth="1.5" />
    <circle
      cx="24"
      cy="24"
      r="12.75"
      stroke="currentColor"
      strokeWidth="0.9"
      opacity="0.55"
    />
    <path
      d="M19.75 29.5v-11l8.5 11v-11"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="24" cy="4.9" r="1.1" fill="currentColor" />
    <circle cx="24" cy="43.1" r="1.1" fill="currentColor" />
    <circle cx="4.9" cy="24" r="1.1" fill="currentColor" />
    <circle cx="43.1" cy="24" r="1.1" fill="currentColor" />
  </svg>
);
