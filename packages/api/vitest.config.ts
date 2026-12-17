import { mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(baseConfig, {
  // Email templates are .tsx under a tsconfig with `jsx: preserve`; compile
  // them so tests can render the real templates.
  oxc: { jsx: { runtime: "automatic" } },
});
