import { cn } from "@workspace/ui";

import type { ComponentProps } from "react";

interface RadialGlowProps extends ComponentProps<"div"> {
  /** Alpha of the brass wash, 0-100. Keep it subtle; 15-20 reads well on paper. */
  intensity?: number;
}

/**
 * Radial brass lighting behind a focal artifact. The only gradient wash
 * allowed on the page, and only behind the hero receipt and the final seal.
 */
export const RadialGlow = ({ className, intensity = 18 }: RadialGlowProps) => (
  <div
    aria-hidden
    className={cn("pointer-events-none absolute inset-0", className)}
    style={{
      background: `radial-gradient(closest-side, color-mix(in oklab, var(--color-secondary) ${intensity}%, transparent), transparent 72%)`,
    }}
  />
);
