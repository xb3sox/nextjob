import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    // Unit tests must never reach a real AI provider. A developer shell or CI
    // can export OPENAI_API_KEY (turbo passes it through), and the AI paths
    // call the provider whenever it is set. Tests that exercise those paths
    // set a fake key themselves and mock the SDK.
    env: {
      OPENAI_API_KEY: "",
    },
    exclude: [...configDefaults.exclude, "**/e2e/**"],
    coverage: {
      enabled: true,
      provider: "v8",
      reporter: [
        [
          "json",
          {
            file: `../coverage.json`,
          },
        ],
      ],
    },
  },
});
