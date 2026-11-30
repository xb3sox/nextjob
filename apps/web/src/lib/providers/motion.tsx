"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { type FC } from "react";

interface MotionProviderProps {
  readonly children: React.ReactNode;
}

const loadFeatures = () =>
  import("./motion-features").then((module) => module.default);

/**
 * Animation features load after the page, and visitors who ask for reduced
 * motion get none. Components animate with `m` so they stay lightweight.
 */
export const MotionProvider: FC<MotionProviderProps> = ({ children }) => (
  <LazyMotion features={loadFeatures}>
    <MotionConfig reducedMotion="user">{children}</MotionConfig>
  </LazyMotion>
);

MotionProvider.displayName = "MotionProvider";
