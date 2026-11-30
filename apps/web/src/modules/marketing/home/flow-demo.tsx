"use client";

import { AnimatePresence, m, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

/**
 * The hero's product demo: one application moving through the five steps
 * the product actually takes (scan, match, tailor, approve, receipt), drawn from
 * the app's own tokens so it follows the theme and the reading direction.
 * It advances on its own only while visible, not hovered or focused, not
 * paused, and when the visitor has not asked for reduced motion.
 */

const STEP_MS = 3800;
// ease-out-quart
const EASE = [0.25, 1, 0.5, 1] as const;

export interface FlowDemoText {
  label: string;
  sample: string;
  role: string;
  pause: string;
  play: string;
  steps: {
    scan: { label: string; lines: [string, string, string]; status: string };
    match: {
      label: string;
      score: string;
      scoreLabel: string;
      strengths: [string, string];
      gap: string;
    };
    tailor: { label: string; removed: string; added: string; stamp: string };
    approve: {
      label: string;
      resume: string;
      answers: string;
      letter: string;
      status: string;
      action: string;
    };
    receipt: {
      label: string;
      sentLabel: string;
      sentValue: string;
      digestLabel: string;
      digestValue: string;
      status: string;
    };
  };
}

const STEP_KEYS = ["scan", "match", "tailor", "approve", "receipt"] as const;
type StepKey = (typeof STEP_KEYS)[number];

export const FlowDemo = ({ text }: { text: FlowDemoText }) => {
  const ref = useRef<HTMLElement>(null);
  const isVisible = useInView(ref, { amount: 0.4 });
  const prefersReducedMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const isRunning =
    !prefersReducedMotion && !isPaused && !isHovered && !isFocused && isVisible;

  useEffect(() => {
    if (!isRunning) return;
    const timer = setTimeout(
      () => setActive((active + 1) % STEP_KEYS.length),
      STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [isRunning, active]);

  const activeKey = STEP_KEYS[active] ?? "scan";

  return (
    <figure
      ref={ref}
      aria-label={text.label}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setIsFocused(false);
      }}
      className="bg-card relative w-full overflow-hidden rounded-xl border shadow-xs"
    >
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 text-sm font-medium">{text.role}</p>
          <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium">
            {text.sample}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsPaused((paused) => !paused)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -me-1.5 grid size-8 shrink-0 place-items-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none motion-reduce:hidden"
          aria-label={isPaused ? text.play : text.pause}
        >
          {isPaused ? (
            <Icons.Play className="size-3.5" aria-hidden />
          ) : (
            <Icons.Pause className="size-3.5" aria-hidden />
          )}
        </button>
      </div>

      <div className="relative min-h-[212px] px-5 py-5 sm:min-h-[196px]">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={activeKey}
            data-step={activeKey}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.38, ease: EASE }
            }
          >
            <StepPanel step={activeKey} text={text} />
          </m.div>
        </AnimatePresence>
      </div>

      <ol className="grid grid-cols-5 border-t">
        {STEP_KEYS.map((key, index) => {
          const isActive = index === active;
          const isDone = index < active;
          return (
            <li key={key} className="border-s first:border-s-0">
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "focus-visible:ring-ring relative flex w-full flex-col items-start gap-1 overflow-hidden px-2 pt-3 pb-3.5 text-start transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-4",
                  isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="text-2xs font-mono tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="max-w-full text-xs leading-tight font-medium break-words sm:text-[13px]">
                  {text.steps[key].label}
                </span>
                <span
                  aria-hidden
                  className="bg-border absolute inset-x-0 top-0 h-0.5"
                />
                <span
                  aria-hidden
                  key={isActive && isRunning ? `run-${active}` : `idle-${key}`}
                  className={cn(
                    "bg-foreground absolute inset-x-0 top-0 h-0.5 origin-left rtl:origin-right",
                    isActive && isRunning && "flow-progress",
                    isActive && !isRunning && "scale-x-100",
                    isDone && "scale-x-100 opacity-40",
                    !isActive && !isDone && "scale-x-0",
                  )}
                  style={
                    isActive && isRunning
                      ? { animationDuration: `${STEP_MS}ms` }
                      : undefined
                  }
                />
              </button>
            </li>
          );
        })}
      </ol>
    </figure>
  );
};

const StatusPill = ({
  tone,
  children,
}: {
  tone: "success" | "warning";
  children: React.ReactNode;
}) => (
  <span
    className={cn(
      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
      tone === "success" && "bg-success/10 text-success dark:bg-success/20",
      tone === "warning" && "bg-warning/10 text-warning dark:bg-warning/20",
    )}
  >
    {tone === "success" ? (
      <Icons.Check className="size-3" strokeWidth={3} aria-hidden />
    ) : (
      <Icons.Clock className="size-3" aria-hidden />
    )}
    {children}
  </span>
);

const StepPanel = ({ step, text }: { step: StepKey; text: FlowDemoText }) => {
  if (step === "scan") {
    const s = text.steps.scan;
    return (
      <div className="flex flex-col items-start gap-4">
        <ul className="w-full space-y-2 font-mono text-xs" dir="auto">
          {s.lines.map((line, index) => (
            <li key={line} className="flex items-start gap-2">
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 size-1.5 shrink-0 rounded-full",
                  index === s.lines.length - 1
                    ? "bg-success"
                    : "bg-muted-foreground/50",
                )}
              />
              {line}
            </li>
          ))}
        </ul>
        <StatusPill tone="success">{s.status}</StatusPill>
      </div>
    );
  }

  if (step === "match") {
    const s = text.steps.match;
    return (
      <div className="flex items-start gap-5">
        <div className="flex shrink-0 flex-col items-center gap-1">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">
            {s.score}
          </span>
          <span className="text-muted-foreground text-xs">{s.scoreLabel}</span>
        </div>
        <ul className="min-w-0 space-y-2 text-[13.5px] leading-snug">
          {s.strengths.map((strength) => (
            <li key={strength} className="flex items-start gap-2">
              <Icons.Check
                className="text-success mt-0.5 size-3.5 shrink-0"
                strokeWidth={3}
                aria-hidden
              />
              {strength}
            </li>
          ))}
          <li className="text-muted-foreground flex items-start gap-2">
            <Icons.Minus className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {s.gap}
          </li>
        </ul>
      </div>
    );
  }

  if (step === "tailor") {
    const s = text.steps.tailor;
    return (
      <div className="flex flex-col items-start gap-4">
        <div className="flex flex-col gap-2 text-[13.5px] leading-relaxed">
          <p className="text-muted-foreground decoration-destructive/50 line-through">
            {s.removed}
          </p>
          <p className="text-foreground">
            <span className="bg-success/10 dark:bg-success/20 rounded box-decoration-clone px-1 py-0.5">
              {s.added}
            </span>
          </p>
        </div>
        <StatusPill tone="success">{s.stamp}</StatusPill>
      </div>
    );
  }

  if (step === "approve") {
    const s = text.steps.approve;
    return (
      <div className="flex flex-col items-start gap-4">
        <ul className="w-full divide-y text-[13.5px]">
          {[s.resume, s.answers, s.letter].map((line) => (
            <li
              key={line}
              className="flex items-center gap-2.5 py-2 first:pt-0"
            >
              <Icons.FileText
                className="text-muted-foreground size-3.5 shrink-0"
                aria-hidden
              />
              {line}
            </li>
          ))}
        </ul>
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <StatusPill tone="warning">{s.status}</StatusPill>
          <span
            aria-hidden
            className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-xs font-medium"
          >
            {s.action}
          </span>
        </div>
      </div>
    );
  }

  const s = text.steps.receipt;
  return (
    <div className="flex flex-col items-start gap-4">
      <dl className="w-full divide-y text-[13.5px]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0">
          <dt className="text-muted-foreground">{s.sentLabel}</dt>
          <dd className="font-mono text-xs tabular-nums" dir="ltr">
            {s.sentValue}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
          <dt className="text-muted-foreground">{s.digestLabel}</dt>
          <dd className="font-mono text-xs" dir="ltr">
            {s.digestValue}
          </dd>
        </div>
      </dl>
      <StatusPill tone="success">{s.status}</StatusPill>
    </div>
  );
};
