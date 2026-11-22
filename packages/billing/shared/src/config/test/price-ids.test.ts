import { afterEach, describe, expect, it, vi } from "vitest";

const loadIds = async () => {
  vi.resetModules();
  const { config } = await import("../index");
  const starter = config.plans.find((plan) => plan.id === "starter");
  return starter?.variants
    .filter((variant) => "interval" in variant && variant.trialDays)
    .map((variant) => variant.id);
};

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
