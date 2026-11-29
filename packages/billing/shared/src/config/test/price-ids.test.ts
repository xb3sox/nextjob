import { afterEach, describe, expect, it, vi } from "vitest";

const loadIds = async () => {
  vi.resetModules();
  const { config } = await import("../index");
  const starter = config.plans.find((plan) => plan.id === "starter");
  return starter?.variants
    .filter((variant) => "interval" in variant && variant.trialDays)
    .map((variant) => variant.id);
};

// Each case re-imports the whole billing config after stubbing the
// environment. Under turbo's parallel test load on CI that cold import alone
// can pass vitest's 5s default, so this file gets a longer budget.
vi.setConfig({ testTimeout: 30_000 });

describe("Stripe price ids of the Starter plan", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the environment ids when they are set", async () => {
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY", "price_live_m");
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_YEARLY", "price_live_y");
    vi.stubEnv("NODE_ENV", "production");
    const ids = await loadIds();
    expect(ids).toContain("price_live_m");
    expect(ids).toContain("price_live_y");
  });

  it("falls back to the test-mode ids outside production", async () => {
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY", "");
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_YEARLY", "");
    vi.stubEnv("NODE_ENV", "development");
    const ids = await loadIds();
    expect(ids?.some((id) => id.startsWith("price_1UeWB"))).toBe(true);
  });

  it("never uses a test-mode id in production when the environment is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_MONTHLY", "");
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PRICE_STARTER_YEARLY", "");
    vi.stubEnv("NODE_ENV", "production");
    const ids = await loadIds();
    expect(ids?.some((id) => id.startsWith("price_1UeWB"))).toBe(false);
    expect(ids).toContain("unconfigured-starter-monthly");
    expect(ids).toContain("unconfigured-starter-yearly");
  });
});
