"use client";

import * as React from "react";

import { cn } from "@workspace/ui";

interface CircularProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly value: number;
  readonly renderLabel?: (progress: number) => React.ReactNode;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly progressClassName?: string;
  readonly progressBgClassName?: string;
  readonly labelClassName?: string;
  readonly showLabel?: boolean;
}

export function CircularProgress({
  value,
  renderLabel,
  className,
  progressClassName,
  progressBgClassName,
  labelClassName,
  showLabel = true,
  size = 44,
  strokeWidth = 3.5,
  ...props
}: CircularProgressProps) {
  const clamped = Math.min(Math.max(value, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      data-slot="circular-progress"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={
        props["aria-labelledby"]
          ? props["aria-label"]
          : (props["aria-label"] ?? `${Math.round(clamped)}%`)
      }
      className={cn(
        "relative flex shrink-0 items-center justify-center",
        className,
      )}
      style={{ width: size, height: size }}
      {...props}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="size-full -rotate-90 overflow-visible"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={cn("text-foreground/15", progressBgClassName)}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={cn(
            "text-foreground transition-[stroke-dashoffset] duration-500 ease-out",
            progressClassName,
          )}
        />
      </svg>
      {showLabel && (
        <div
          className={cn(
            "text-foreground absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums",
            labelClassName,
          )}
        >
          {renderLabel ? renderLabel(clamped) : `${Math.round(clamped)}%`}
        </div>
      )}
    </div>
  );
}
