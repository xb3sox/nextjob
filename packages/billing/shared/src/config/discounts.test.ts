import { describe, expect, it } from "vitest";

import { config } from "./index";

const variantIds = new Set(
  config.plans.flatMap((plan) => plan.variants.map((variant) => variant.id)),
);

describe("billing discounts", () => {
  it("only points at prices that exist in this product's own plans", () => {
    // A discount aimed at an id that is not one of our prices cannot be
    // honoured: the pricing page would advertise an offer checkout never
    // applies. This is what the leftover template "50OFF" offer did.
    for (const discount of config.discounts) {
      for (const id of discount.appliesTo) {
        // The code and id are in the failure title, not the assertion.
        expect(`${discount.code} -> ${id}: ${variantIds.has(id)}`).toBe(
          `${discount.code} -> ${id}: true`,
        );
      }
    }
  });

  it("advertises no offer until a real promotion is configured", () => {
    expect(config.discounts).toEqual([]);
  });
});
