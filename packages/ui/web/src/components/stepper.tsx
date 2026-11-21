"use client";

import * as React from "react";

import { cn } from "@workspace/ui";

import { Icons } from "#components/icons";

// Hand-built composite (no Base UI stepper primitive) — RTL-safe: all
// connector/spacing classes use logical properties (ms/me/start/end).
const StepperContext = React.createContext<{
  orientation: "horizontal" | "vertical";
} | null>(null);

function Stepper({
  orientation = "horizontal",
  className,
  ...props
}: React.ComponentProps<"ol"> & {
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <StepperContext.Provider value={{ orientation }}>
      <ol
        data-slot="stepper"
        data-orientation={orientation}
        className={cn(
          "flex w-full gap-2",
          orientation === "horizontal" ? "flex-row items-center" : "flex-col",
          className,
        )}
        {...props}
      />
    </StepperContext.Provider>
  );
}

function StepperItem({
  className,
  step,
  state,
  current,
  ...props
}: React.ComponentProps<"li"> & {
  step: number;
  state?: "active" | "completed";
  current?: boolean;
}) {
  return (
    <li
      data-slot="stepper-item"
      className={cn(
        "group/step flex items-center not-last:flex-1",
        "group-data-[orientation=vertical]/stepper:flex-col group-data-[orientation=vertical]/stepper:items-start",
        className,
      )}
      aria-current={current || state === "active" ? "step" : undefined}
      data-step={step}
      data-state={state}
      {...props}
    />
  );
}

function StepperTrigger({
  className,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="stepper-trigger"
      className={cn(
        "focus-visible:ring-ring/40 flex items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-64",
        "group-data-[orientation=vertical]/stepper:items-start",
        className,
      )}
      {...props}
    />
  );
}

function StepperIndicator({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stepper-indicator"
      className={cn(
        "border-input bg-background flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums transition-colors",
        "group-data-[state=active]/step:border-primary group-data-[state=active]/step:bg-primary group-data-[state=active]/step:text-primary-foreground",
        "group-data-[state=completed]/step:border-primary group-data-[state=completed]/step:bg-primary group-data-[state=completed]/step:text-primary-foreground",
        className,
      )}
      {...props}
    >
      {children ?? (
        <Icons.Check
          className="hidden group-data-[state=completed]/step:block [&_svg:not([class*='size-'])]:size-4"
          data-icon="inline"
        />
      )}
    </div>
  );
}

function StepperTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stepper-title"
      className={cn("text-sm leading-none font-medium", className)}
      {...props}
    />
  );
}

function StepperDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stepper-description"
      className={cn("text-muted-foreground text-xs", className)}
      {...props}
    />
  );
}

function StepperSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const context = React.useContext(StepperContext);
  return (
    <div
      data-slot="stepper-separator"
      className={cn(
        "bg-muted group-data-[state=completed]/step:bg-primary m-0.5 flex-1 rounded-full transition-colors",
        context?.orientation === "horizontal"
          ? "h-0.5 self-center"
          : "ms-3.5 w-0.5 self-stretch",
        className,
      )}
      {...props}
    />
  );
}

export {
  Stepper,
  StepperItem,
  StepperTrigger,
  StepperIndicator,
  StepperTitle,
  StepperDescription,
  StepperSeparator,
};
