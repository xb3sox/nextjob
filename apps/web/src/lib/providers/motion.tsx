"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { type FC } from "react";

interface MotionProviderProps {
  readonly children: React.ReactNode;
}

const loadFeatures = () =>
  import("./motion-features").then((module) => module.default);

/**
 * Animation features load in their own chunk after the page instead of in
 * the first-load bundle; components animate with `m` so they stay light.
 * MotionConfig follows the visitor's reduced-motion setting for transforms,
 * and components with other animations check it themselves.
 */
export const MotionProvider: FC<MotionProviderProps> = ({ children }) => (
  <LazyMotion features={loadFeatures}>
    <MotionConfig reducedMotion="user">{children}</MotionConfig>
  </LazyMotion>
);

MotionProvider.displayName = "MotionProvider";
