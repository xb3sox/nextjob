"use client";

import { MotionConfig } from "motion/react";
import { type FC } from "react";

interface MotionProviderProps {
  readonly children: React.ReactNode;
}

export const MotionProvider: FC<MotionProviderProps> = ({ children }) => (
  <MotionConfig reducedMotion="user">{children}</MotionConfig>
);

MotionProvider.displayName = "MotionProvider";
