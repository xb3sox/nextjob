import { mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

// The email templates keep `jsx: preserve` for React Email; tests that render
// them through `@workspace/email` need the JSX compiled here.
export default mergeConfig(baseConfig, {
  oxc: { jsx: { runtime: "automatic" } },
});
