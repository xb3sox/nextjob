import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(
  baseConfig,
  defineConfig({
    // The app's tsconfig keeps JSX as-is for Next, which Vite cannot parse, so
    // component tests transform it themselves.
    oxc: { jsx: { runtime: "automatic" } },
    resolve: {
      // The app's `~/` import alias (tsconfig paths).
      alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
    },
  }),
);
