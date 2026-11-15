"use client";

import * as React from "react";

import { cn } from "@workspace/ui";

// Hand-built composite (no registry timeline in base style) — RTL-safe:
// anchors use logical properties (start-/ms-), never physical left/right.
function Timeline({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="timeline"
      className={cn("relative flex flex-col", className)}
      {...props}
    />
  );
}

function TimelineItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="timeline-item"
      className={cn(
        "group/timeline-item not-last:before:bg-border relative flex flex-col gap-1 pb-6 not-last:before:absolute not-last:before:inset-y-0 not-last:before:start-[11px] not-last:before:w-px",
        className,
      )}
      {...props}
    />
  );
}

function TimelineDot({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-dot"
      className={cn(
        "border-primary bg-background absolute start-1 top-1 flex size-3 items-center justify-center rounded-full border",
        className,
      )}
      {...props}
    />
  );
}

function TimelineHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-header"
      className={cn("flex items-center gap-2 ps-6", className)}
      {...props}
    />
  );
}

function TimelineTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-title"
      className={cn("text-sm leading-none font-medium", className)}
      {...props}
    />
  );
}

function TimelineDate({ className, ...props }: React.ComponentProps<"time">) {
  return (
    <time
      data-slot="timeline-date"
      className={cn("text-muted-foreground text-xs tabular-nums", className)}
      {...props}
    />
  );
}

function TimelineContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-content"
      className={cn("text-muted-foreground ps-6 text-sm", className)}
      {...props}
    />
  );
}

export {
  Timeline,
  TimelineItem,
  TimelineDot,
  TimelineHeader,
  TimelineTitle,
  TimelineDate,
  TimelineContent,
};
