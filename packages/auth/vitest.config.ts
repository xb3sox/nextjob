import { defineConfig, mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(
  baseConfig,
  defineConfig({
    // Email templates keep JSX as-is (tsconfig), which Vite cannot parse, so
    // the welcome-email render test transforms it here.
    oxc: { jsx: { runtime: "automatic" } },
  }),
);
