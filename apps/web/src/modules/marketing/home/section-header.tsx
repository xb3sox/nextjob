import { cn } from "@workspace/ui";
import { BlurFade } from "@workspace/ui-web/blur-fade";

import type { ComponentProps } from "react";

interface SectionHeaderProps extends ComponentProps<"header"> {
  title: string;
  description?: string;
  descriptionClassName?: string;
}

/** The one heading style every homepage section uses. */
export const SectionHeader = ({
  title,
  description,
  descriptionClassName,
  className,
  children,
  ...props
}: SectionHeaderProps) => (
  <BlurFade inView className={cn("max-w-2xl", className)}>
    <header className="flex flex-col items-start" {...props}>
      <h2 className="text-[clamp(2rem,1.5rem+2vw,3rem)] leading-[1.05] font-semibold tracking-tighter text-balance">
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            "text-muted-foreground mt-4 text-lg text-pretty",
            descriptionClassName,
          )}
        >
          {description}
        </p>
      ) : null}
      {children}
    </header>
  </BlurFade>
);
