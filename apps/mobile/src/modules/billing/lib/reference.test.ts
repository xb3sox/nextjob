import { describe, expect, it } from "vitest";

import { BillingReference } from "@workspace/billing";

import { resolveBillingReferences } from "./reference";

const subscriber = {
  userId: "user-subscriber",
  activeOrganizationId: "legacy-team",
  memberOrganizationId: "legacy-team",
  canReadOrganizationBilling: true,
  canManageOrganizationBilling: true,
};

const legacy = { id: "legacy-team", type: BillingReference.ORGANIZATION };

describe("native subscription references", () => {
  it("keeps legacy management and store restore on the original organization", () => {
    expect(resolveBillingReferences(subscriber)).toEqual({
      personal: { id: "user-subscriber", type: BillingReference.USER },
      legacy,
      store: legacy,
      restore: legacy,
    });
  });

  it("gives read-only members management visibility without restore", () => {
    expect(
      resolveBillingReferences({
        ...subscriber,
        canManageOrganizationBilling: false,
      }),
    ).toMatchObject({ legacy, store: legacy, restore: null });
  });

  it("does not fall back to personal restore when the legacy member is stale", () => {
    expect(
      resolveBillingReferences({
        ...subscriber,
        memberOrganizationId: "different-team",
      }),
    ).toMatchObject({ legacy: null, store: null, restore: null });
  });

  it("keeps personal billing for candidates without a legacy reference", () => {
    expect(
      resolveBillingReferences({ ...subscriber, activeOrganizationId: null }),
    ).toMatchObject({
      legacy: null,
      restore: { id: "user-subscriber", type: BillingReference.USER },
    });
  });
});
