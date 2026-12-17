import { describe, expect, it } from "vitest";

import { toLifecycleEmail } from "./lifecycle";

const event = (
  type: string,
  object: Record<string, unknown>,
  id = "evt_1",
) => ({
  id,
  object: "event",
  type,
  data: { object },
});

const TRIAL_END = 1_766_534_400; // 2025-12-24T00:00:00Z

const trialWillEnd = (overrides: Record<string, unknown> = {}, id?: string) =>
  event(
    "customer.subscription.trial_will_end",
    {
      id: "sub_1",
      customer: "cus_1",
      status: "trialing",
      trial_end: TRIAL_END,
      ...overrides,
    },
    id,
  );

const paymentFailed = (overrides: Record<string, unknown> = {}, id?: string) =>
  event(
    "invoice.payment_failed",
    {
      id: "in_1",
      customer: "cus_1",
      amount_due: 2900,
      amount_remaining: 1900,
      currency: "usd",
      attempt_count: 1,
      next_payment_attempt: TRIAL_END,
      ...overrides,
    },
    id,
  );

describe("toLifecycleEmail", () => {
  it("maps a trial about to end to the trial-ending email", () => {
    expect(toLifecycleEmail(trialWillEnd())).toEqual({
      template: "trial-ending",
      customerId: "cus_1",
      idempotencyKey: `stripe:trial-ending:sub_1:${TRIAL_END}`,
      variables: { trialEndsAt: "2025-12-24T00:00:00.000Z" },
    });
  });

  it("maps a failed payment to the payment-failed email", () => {
    expect(toLifecycleEmail(paymentFailed())).toEqual({
      template: "payment-failed",
      customerId: "cus_1",
      idempotencyKey: "stripe:payment-failed:in_1:1",
      variables: {
        amountDue: 1900,
        currency: "usd",
        nextAttemptAt: "2025-12-24T00:00:00.000Z",
      },
    });
  });

  it("keeps the next retry empty when Stripe will not retry", () => {
    expect(
      toLifecycleEmail(paymentFailed({ next_payment_attempt: null }))
        ?.variables,
    ).toMatchObject({ nextAttemptAt: null });
  });

  it("reads the customer id from an expanded customer", () => {
    expect(
      toLifecycleEmail(paymentFailed({ customer: { id: "cus_2" } }))
        ?.customerId,
    ).toBe("cus_2");
  });

  it("gives a replayed event the same key, so it is sent once", () => {
    const first = toLifecycleEmail(paymentFailed({}, "evt_a"));
    const replay = toLifecycleEmail(paymentFailed({}, "evt_b"));
    expect(replay?.idempotencyKey).toBe(first?.idempotencyKey);
    expect(toLifecycleEmail(trialWillEnd({}, "evt_b"))?.idempotencyKey).toBe(
      toLifecycleEmail(trialWillEnd({}, "evt_a"))?.idempotencyKey,
    );
  });

  it("gives a later retry of the same invoice its own key", () => {
    expect(
      toLifecycleEmail(paymentFailed({ attempt_count: 2 }))?.idempotencyKey,
    ).toBe("stripe:payment-failed:in_1:2");
  });

  it.each([
    [
      "a zero-charge (free pilot) invoice",
      paymentFailed({ amount_due: 0, amount_remaining: 0 }),
    ],
    ["an invoice without a customer", paymentFailed({ customer: null })],
    ["a subscription no longer trialing", trialWillEnd({ status: "active" })],
    [
      "a trial set to cancel at its end",
      trialWillEnd({ cancel_at_period_end: true }),
    ],
    ["a trial with a cancel date", trialWillEnd({ cancel_at: TRIAL_END })],
    ["an invoice already paid in full", paymentFailed({ amount_remaining: 0 })],
    ["a trial without an end", trialWillEnd({ trial_end: null })],
    ["an unrelated event", event("invoice.created", { id: "in_1" })],
  ])("sends nothing for %s", (_case, input) => {
    expect(toLifecycleEmail(input)).toBeNull();
  });
});
