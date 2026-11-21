import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

/**
 * Miniature product-UI illustrations for the homepage. Every word comes in
 * through props (translated by the parent section); the mockups themselves
 * are decorative, so each root is aria-hidden.
 */

const BRASS =
  "text-brass-ink dark:text-brass-bright border-brass/30 dark:border-brass-bright/30 bg-brass/15 dark:bg-brass-bright/15";

interface LedgerMiniProps {
  head: string;
  count: string;
  rows: Array<{
    claim: string;
    source: string;
    delta?: string;
  }>;
}

export const LedgerMini = ({ head, count, rows }: LedgerMiniProps) => (
  <div
    aria-hidden
    className="bg-card overflow-hidden rounded-xl border shadow-xs"
  >
    <div className="text-muted-foreground flex items-center justify-between gap-4 border-b px-4.5 py-3 text-xs">
      <span>{head}</span>
      <span>{count}</span>
    </div>
    {rows.map((row, rowIndex) => (
      <div
        key={`${rowIndex}-${row.claim}`}
        className="flex items-center gap-3 border-b border-dashed px-4.5 py-3 text-[13px] last:border-b-0"
      >
        <span className="border-success/35 bg-success/15 text-success grid size-[18px] shrink-0 place-items-center rounded-full border">
          <Icons.Check className="size-2.5" strokeWidth={3} />
        </span>
        <div className="min-w-0">
          <p className="leading-snug">{row.claim}</p>
          <p className="text-muted-foreground mt-0.5 text-xs">{row.source}</p>
        </div>
        {row.delta ? (
          <span
            className={cn(
              "text-2xs ms-auto shrink-0 rounded-full border px-2 py-0.5 font-mono",
              BRASS,
            )}
          >
            {row.delta}
          </span>
        ) : null}
      </div>
    ))}
  </div>
);

interface ReceiptMiniProps {
  lines: Array<{ label: string; value: string; strong?: boolean }>;
  verify: string;
}

export const ReceiptMini = ({ lines, verify }: ReceiptMiniProps) => (
  // Deliberately unboxed: it sits inside a bento card, so adding its own
  // border/background would read as a nested card (banned by DESIGN.md).
  <div aria-hidden className="relative px-1 py-2">
    <div className="text-muted-foreground text-2xs flex flex-col gap-0.5 font-mono">
      {lines.map((line) => (
        <p key={line.label} className="flex justify-between gap-4 py-0.5">
          <span>{line.label}</span>
          <span
            className={cn(
              line.strong && "text-foreground font-medium",
              "truncate",
            )}
            dir="ltr"
          >
            {line.value}
          </span>
        </p>
      ))}
    </div>
    <div className="my-2 border-t border-dashed" />
    <div className="flex items-center gap-2">
      <span className="border-success text-success grid size-5 place-items-center rounded-full border-[1.5px]">
        <Icons.Check className="size-2.5" strokeWidth={3} />
      </span>
      <span className="text-success text-2xs font-mono">{verify}</span>
    </div>
  </div>
);

interface TailorMiniProps {
  segments: Array<{ text: string; term?: boolean }>;
  stamp: string;
}

export const TailorMini = ({ segments, stamp }: TailorMiniProps) => (
  <div aria-hidden className="mt-4">
    <p className="border-s-2 ps-3 text-[13px] leading-[1.9]">
      {segments.map((segment, index) =>
        segment.term ? (
          <span
            key={segment.text}
            className={cn(
              "mx-0.5 rounded-sm border-b px-1 py-px font-medium",
              "border-success/50 text-success bg-success/10 dark:bg-success/20",
            )}
          >
            {segment.text}
          </span>
        ) : (
          <span key={`${segment.text}-${index}`}>{segment.text}</span>
        ),
      )}
    </p>
    <span className="bg-success/10 text-success dark:bg-success/20 mt-4 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
      <Icons.Check className="size-2.5" strokeWidth={3} />
      {stamp}
    </span>
  </div>
);
