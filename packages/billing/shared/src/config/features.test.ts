import { describe, expect, it } from "vitest";

import { BillingPlan } from "../types";
import { FEATURES } from "./features";

describe("plan features", () => {
  it.each(Object.values(BillingPlan))(
    "lists the human review before submission on the %s plan",
    (plan) => {
      // Nothing is submitted without the candidate's explicit approval, on
      // every plan: no code gates it by plan, and it is the product's central
      // promise. A plan comparison that shows it as missing from one tier says
      // the opposite, so it must appear on all of them.
      expect(Object.values(FEATURES[plan])).toContain("STANDARD_REVIEW_MODE");
    },
  );

  it("keeps every plan a superset of the plan below it", () => {
    const order = [
      BillingPlan.FREE,
      BillingPlan.STARTER,
      BillingPlan.PRO,
      BillingPlan.POWER,
    ] as const;

    for (let i = 1; i < order.length; i++) {
      const lower = Object.values(FEATURES[order[i - 1]!]);
      const higher = Object.values(FEATURES[order[i]!]);
      for (const feature of lower) {
        expect(higher).toContain(feature);
      }
    }
  });
});
