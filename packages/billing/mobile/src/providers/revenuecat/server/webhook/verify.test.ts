import { describe, expect, it } from "vitest";

import { isAuthorizedWebhook } from "./verify";

describe("RevenueCat webhook authorization", () => {
  it("accepts the configured secret", () => {
    expect(isAuthorizedWebhook("Bearer s3cret", "Bearer s3cret")).toBe(true);
  });

  it("rejects a different, shorter or longer value", () => {
    expect(isAuthorizedWebhook("Bearer wrong", "Bearer s3cret")).toBe(false);
    expect(isAuthorizedWebhook("Bearer s3cre", "Bearer s3cret")).toBe(false);
    expect(isAuthorizedWebhook("Bearer s3cret!", "Bearer s3cret")).toBe(false);
  });

  it("never authorizes without a configured secret or a header", () => {
    expect(isAuthorizedWebhook("", "")).toBe(false);
    expect(isAuthorizedWebhook("anything", undefined)).toBe(false);
    expect(isAuthorizedWebhook(null, "Bearer s3cret")).toBe(false);
  });
});
