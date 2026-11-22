import { describe, expect, it } from "vitest";

import { config } from "../../config";
import { RecurringInterval } from "../../types";
import { calculateRecurringDiscount } from "../discount";

const recurringVariants = config.plans.flatMap((plan) =>
  plan.variants.filter(
    (variant) => "interval" in variant && !variant.custom && !variant.hidden,
  ),
);

describe("recurring price comparison on the real plans", () => {
  it("never crosses out a price on a daily or weekly card", () => {
    const short = recurringVariants.filter(
      (variant) =>
        "interval" in variant &&
        (variant.interval === RecurringInterval.DAY ||
          variant.interval === RecurringInterval.WEEK),
    );
    expect(short.length).toBeGreaterThan(0);
    const crossedOut = short
      .filter((variant) => calculateRecurringDiscount(variant) !== null)
      .map((variant) => variant.id);
    expect(crossedOut).toEqual([]);
  });

  it("never compares against a daily or weekly price", () => {
    for (const variant of recurringVariants) {
      const result = calculateRecurringDiscount(variant);
      if (!result) continue;
      const original = result.original;
      expect("interval" in original).toBe(true);
      // The crossed-out price is built from a variant a customer would
      // really choose between (a month or a year), not from a day times 30.
      const source = recurringVariants.find((v) => v.id === original.id);
      expect(source && "interval" in source ? source.interval : null).toSatisfy(
        (interval: RecurringInterval | null) =>
          interval === RecurringInterval.MONTH ||
          interval === RecurringInterval.YEAR,
      );
    }
  });

  it("does not cross out the monthly price of a plan that has daily and weekly prices", () => {
    const monthlyWithShorterSiblings = recurringVariants.filter((variant) => {
      if (!("interval" in variant)) return false;
      if (variant.interval !== RecurringInterval.MONTH) return false;
      const plan = config.plans.find((p) =>
        p.variants.some((v) => v.id === variant.id),
      );
      return plan?.variants.some(
        (v) => "interval" in v && v.interval === RecurringInterval.DAY,
      );
    });
    expect(monthlyWithShorterSiblings.length).toBeGreaterThan(0);
    const crossedOut = monthlyWithShorterSiblings
      .filter((variant) => calculateRecurringDiscount(variant) !== null)
      .map((variant) => variant.id);
    expect(crossedOut).toEqual([]);
  });
});
