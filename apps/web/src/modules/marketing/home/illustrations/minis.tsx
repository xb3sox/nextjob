import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

/**
 * Miniature product-UI illustrations for the homepage. Every word comes in
 * through props (translated by the parent section); the mockups themselves
 * are decorative, so each root is aria-hidden.
 */

const BRASS =
  "text-brass dark:text-brass-bright border-brass/30 dark:border-brass-bright/30 bg-brass/15 dark:bg-brass-bright/15";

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
    <div className="text-muted-foreground flex items-center justify-between gap-4 border-b px-4.5 py-3 font-mono text-[11px]">
      <span>{head}</span>
      <span className="opacity-80">{count}</span>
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
          <p className="text-muted-foreground mt-0.5 font-mono text-[10px] tracking-[0.04em]">
            {row.source}
          </p>
        </div>
        {row.delta ? (
          <span
            className={cn(
              "ms-auto shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px]",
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
    <div className="text-muted-foreground flex flex-col gap-0.5 font-mono text-[10.5px]">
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
      <span className="text-success font-mono text-[10px]">{verify}</span>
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
              "mx-0.5 rounded-sm border-b px-1 py-px font-mono text-[11px]",
              "border-brass dark:border-brass-bright text-brass dark:text-brass-bright bg-brass/15 dark:bg-brass-bright/15",
            )}
          >
            {segment.text}
          </span>
        ) : (
          <span key={`${segment.text}-${index}`}>{segment.text}</span>
        ),
      )}
    </p>
    <span className="border-success/40 text-success mt-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px]">
      <Icons.Check className="size-2.5" strokeWidth={3} />
      {stamp}
    </span>
  </div>
);

interface FitMiniProps {
  score: number;
  chips: Array<{ text: string; tone: "plus" | "minus" }>;
}

export const FitMini = ({ score, chips }: FitMiniProps) => {
  // Needle position on a semicircle: 0 sweeps left, 100 sweeps right.
  const angle = (score / 100) * Math.PI;
  const needleX = 90 - 76 * Math.cos(angle);
  const needleY = 96 - 76 * Math.sin(angle);

  return (
    <div aria-hidden className="mt-4 grid justify-items-center">
      <div dir="ltr">
        <svg viewBox="0 0 180 104" fill="none" className="w-[180px]">
          <path
            d="M 14 96 A 76 76 0 0 1 166 96"
            stroke="var(--color-border)"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d={`M 14 96 A 76 76 0 0 1 ${needleX.toFixed(1)} ${needleY.toFixed(1)}`}
            stroke="var(--color-brass)"
            className="dark:stroke-brass-bright"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <circle
            cx={needleX.toFixed(1)}
            cy={needleY.toFixed(1)}
            r="6"
            fill="var(--color-card)"
            stroke="var(--color-brass)"
            className="dark:stroke-brass-bright"
            strokeWidth="1.5"
          />
          <text
            x="90"
            y="88"
            textAnchor="middle"
            fill="var(--color-foreground)"
            fontFamily="var(--font-sans)"
            fontSize="26"
            fontWeight="600"
          >
            {score}
          </text>
          <text
            x="14"
            y="30"
            fill="var(--color-muted-foreground)"
            fontFamily="var(--font-mono)"
            fontSize="8"
          >
            /100
          </text>
        </svg>
      </div>
      <div className="mt-2.5 flex flex-wrap justify-center gap-2">
        {chips.map((chip) => (
          <span
            key={chip.text}
            className={cn(
              "bg-background rounded-full border px-2.5 py-0.5 font-mono text-[10.5px]",
              chip.tone === "plus"
                ? "border-success/40 text-success"
                : "border-brass/35 dark:border-brass-bright/35 text-brass dark:text-brass-bright",
            )}
          >
            {chip.text}
          </span>
        ))}
      </div>
    </div>
  );
};

export const GatesMini = () => (
  <div aria-hidden className="mt-4 flex items-center gap-2.5">
    <span className="border-border bg-background text-muted-foreground grid size-[34px] place-items-center rounded-lg border">
      <Icons.Eye className="size-4" />
    </span>
    <span className="w-5 border-t border-dashed" />
    <span
      className={cn(
        "grid size-[34px] place-items-center rounded-lg border",
        BRASS,
      )}
    >
      <Icons.Check className="size-4" strokeWidth={2.5} />
    </span>
    <span className="w-5 border-t border-dashed" />
    <span className="border-border bg-background text-muted-foreground grid size-[34px] place-items-center rounded-lg border">
      <Icons.ArrowRight className="size-4 rtl:rotate-180" />
    </span>
  </div>
);

interface LanguagesMiniProps {
  langs: ReadonlyArray<{ label: string; active?: boolean }>;
  note: string;
}

export const LanguagesMini = ({ langs, note }: LanguagesMiniProps) => (
  <div aria-hidden className="mt-4 flex flex-wrap items-center gap-2.5">
    {langs.map((lang) => (
      <span
        key={lang.label}
        className={cn(
          "bg-background rounded-lg border px-3 py-1 font-mono text-xs",
          lang.active
            ? "text-foreground border-foreground font-semibold"
            : "text-muted-foreground",
        )}
      >
        {lang.label}
      </span>
    ))}
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-brass dark:text-brass-bright size-4"
    >
      <path d="M8 3 4 7l4 4" />
      <path d="M4 7h16" />
      <path d="m16 21 4-4-4-4" />
      <path d="M20 17H4" />
    </svg>
    <span className="text-muted-foreground bg-background rounded-full border px-2.5 py-0.5 font-mono text-[10.5px]">
      {note}
    </span>
  </div>
);

/** The tiny "Fig. 02" catalogue label that ties every mockup to the ledger. */
export const FigLabel = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground font-mono text-[10.5px] tracking-[0.12em] uppercase">
    {children}
  </p>
);
