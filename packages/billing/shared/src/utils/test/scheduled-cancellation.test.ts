import { describe, expect, it } from "vitest";

import { SubscriptionStatus } from "../../types";
import { getScheduledCancellation } from "../subscription";

const now = new Date("2026-11-22T12:00:00Z");
const later = new Date("2026-12-06T12:00:00Z");
const earlier = new Date("2026-11-01T12:00:00Z");

describe("getScheduledCancellation", () => {
  it("returns the date for a trialing subscription set to cancel later", () => {
    expect(
      getScheduledCancellation(
        { status: SubscriptionStatus.TRIALING, cancelAt: later },
        now,
      ),
    ).toEqual(later);
  });

  it("returns the date for an active subscription set to cancel later", () => {
    expect(
      getScheduledCancellation(
        { status: SubscriptionStatus.ACTIVE, cancelAt: later },
        now,
      ),
    ).toEqual(later);
  });

  it("returns null when nothing is scheduled", () => {
    expect(
      getScheduledCancellation(
        { status: SubscriptionStatus.TRIALING, cancelAt: null },
        now,
      ),
    ).toBeNull();
    expect(
      getScheduledCancellation({ status: SubscriptionStatus.ACTIVE }, now),
    ).toBeNull();
  });

  it("returns null when the date has already passed", () => {
    expect(
      getScheduledCancellation(
        { status: SubscriptionStatus.ACTIVE, cancelAt: earlier },
        now,
      ),
    ).toBeNull();
  });

  it("returns null for a subscription that is not active", () => {
    expect(
      getScheduledCancellation(
        { status: SubscriptionStatus.CANCELED, cancelAt: later },
        now,
      ),
    ).toBeNull();
  });
});
