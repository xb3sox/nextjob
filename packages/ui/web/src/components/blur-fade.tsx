"use client";

import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef } from "react";

import type { MotionProps, UseInViewOptions, Variants } from "motion/react";
import type * as React from "react";

type MarginType = UseInViewOptions["margin"];

interface BlurFadeProps extends MotionProps {
  children: React.ReactNode;
  className?: string;
  variant?: Variants;
  duration?: number;
  delay?: number;
  offset?: number;
  direction?: "up" | "down" | "left" | "right";
  inView?: boolean;
  inViewMargin?: MarginType;
  blur?: string;
}

const getFilter = (v?: Variants[string]) =>
  typeof v === "function" ? undefined : v?.filter;

export function BlurFade({
  children,
  className,
  variant,
  duration = 0.4,
  delay = 0,
  offset = 6,
  direction = "down",
  inView = false,
  inViewMargin = "-50px",
  blur = "6px",
  ...props
}: BlurFadeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const inViewResult = useInView(ref, { once: true, margin: inViewMargin });
  const isInView = !inView || inViewResult;
  const effectiveOffset = prefersReducedMotion ? 0 : offset;
  const effectiveBlur = prefersReducedMotion ? "0px" : blur;
  const effectiveDuration = prefersReducedMotion ? 0 : duration;
  const defaultVariants: Variants = {
    hidden: {
      [direction === "left" || direction === "right" ? "x" : "y"]:
        direction === "right" || direction === "down"
          ? -effectiveOffset
          : effectiveOffset,
      opacity: prefersReducedMotion ? 1 : 0,
      filter: `blur(${effectiveBlur})`,
    },
    visible: {
      [direction === "left" || direction === "right" ? "x" : "y"]: 0,
      opacity: 1,
      filter: "blur(0px)",
    },
  };
  const combinedVariants = variant ?? defaultVariants;

  const hiddenFilter = getFilter(combinedVariants.hidden);
  const visibleFilter = getFilter(combinedVariants.visible);

  const shouldTransitionFilter =
    !prefersReducedMotion &&
    hiddenFilter != null &&
    visibleFilter != null &&
    hiddenFilter !== visibleFilter;

  return (
    <motion.div
      {...props}
      ref={ref}
      initial={prefersReducedMotion ? false : "hidden"}
      animate={isInView ? "visible" : "hidden"}
      variants={combinedVariants}
      transition={{
        delay: prefersReducedMotion ? 0 : 0.04 + delay,
        duration: effectiveDuration,
        ease: "easeOut",
        ...(shouldTransitionFilter
          ? { filter: { duration: effectiveDuration } }
          : {}),
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
