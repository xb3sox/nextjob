import { cn } from "@workspace/ui";

import type { ComponentProps } from "react";

interface SectionHeaderProps extends ComponentProps<"header"> {
  kicker: string;
  title: string;
  description?: string;
  descriptionClassName?: string;
}

export const SectionHeader = ({
  kicker,
  title,
  description,
  descriptionClassName,
  className,
  ...props
}: SectionHeaderProps) => (
  <header
    className={cn("flex flex-col items-start gap-3", className)}
    {...props}
  >
    <p className="text-brass-ink dark:text-brass-bright flex items-center gap-2.5 font-mono text-xs tracking-[0.02em]">
      <span aria-hidden className="h-px w-7 bg-current opacity-70" />
      {kicker}
    </p>
    <h2 className="mt-1 text-4xl leading-none font-semibold tracking-tighter text-balance md:text-5xl">
      {title}
    </h2>
    {description ? (
      <p
        className={cn(
          "text-muted-foreground",
          descriptionClassName ?? "max-w-[60ch]",
        )}
      >
        {description}
      </p>
    ) : null}
  </header>
);
