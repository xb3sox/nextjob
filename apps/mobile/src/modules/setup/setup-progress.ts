import { pathsConfig } from "../../config/paths";

export const setupSteps = [
  pathsConfig.setup.steps.start,
  pathsConfig.setup.steps.required,
] as const;

// The old purchase step was index 2, after the required choices had been accepted.
export const getSetupStep = (index: number) => setupSteps[index];
