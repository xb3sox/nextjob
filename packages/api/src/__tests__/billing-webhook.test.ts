import { createHmac, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

/**
 * The Stripe webhook (the active billing provider) as the route calls it:
 * signature checked by the real Stripe SDK, subscription and checkout
 * handlers replaced so no database or Stripe API is touched.
 */
// A fresh signing secret per run, as Stripe issues them (whsec_...).
const SECRET = `whsec_${randomBytes(24).toString("hex")}`;
vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_not_used_by_these_tests");
vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);

const { subscriptionStatusChangeHandler, checkoutStatusChangeHandler } =
  vi.hoisted(() => ({
    subscriptionStatusChangeHandler:
      vi.fn<(input: { id: string; customerId: string }) => Promise<void>>(),
    checkoutStatusChangeHandler: vi.fn<(session: unknown) => Promise<void>>(),
  }));
vi.mock(
  "../../../billing/web/src/providers/stripe/subscription",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    subscriptionStatusChangeHandler,
  }),
);
vi.mock(
  "../../../billing/web/src/providers/stripe/checkout",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    checkoutStatusChangeHandler,
  }),
);

// Other provider modules import the database; a webhook check never uses it.
vi.mock("@workspace/db/server", () => ({
  db: new Proxy(
    {},
    {
      get: () => {
        throw new Error("the webhook check touched the database");
      },
    },
  ),
}));

const { webhookHandler } = await import("@workspace/billing-web/server");

/** A Stripe-Signature header the way Stripe signs: v1 = HMAC(t.payload). */
const sign = (payload: string, secret = SECRET, at = Date.now()) => {
  const timestamp = Math.floor(at / 1000);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return `t=${timestamp},v1=${signature}`;
};

const event = (type: string, object: Record<string, unknown>) =>
  JSON.stringify({
    id: "evt_test",
    object: "event",
    type,
    data: { object },
  });

const deliver = (payload: string, signature?: string) =>
  webhookHandler(
    new Request("https://example.test/api/billing/webhook", {
      method: "POST",
      body: payload,
      headers: signature ? { "stripe-signature": signature } : {},
    }),
  );

/** The status and error code a refused delivery gets. */
const refusal = async (pending: Promise<Response>) => {
  const error: unknown = await pending.catch((caught: unknown) => caught);
  if (!(error instanceof HttpException)) throw new Error("not refused");
  return { status: getStatusCode(error), code: error.code };
};

const SUBSCRIPTION = event("customer.subscription.updated", {
  id: "sub_1",
  customer: "cus_1",
});

beforeEach(() => {
  subscriptionStatusChangeHandler.mockReset();
  checkoutStatusChangeHandler.mockReset();
});

describe("Stripe billing webhook", () => {
  it("refuses a delivery without a signature", async () => {
    expect(await refusal(deliver(SUBSCRIPTION))).toEqual({
      status: 400,
      code: "billing:error.webhook.signatureNotFound",
    });
  });

  it.each([
    ["signed with another secret", sign(SUBSCRIPTION, "whsec_someone_else")],
    [
      "signed for a different body",
      sign(
        event("customer.subscription.deleted", {
          id: "sub_1",
          customer: "cus_1",
        }),
      ),
    ],
    [
      "signed too long ago (replayed)",
      sign(SUBSCRIPTION, SECRET, Date.now() - 60 * 60 * 1000),
    ],
    ["with a malformed header", "t=1,v1=not-hex"],
  ])(
    "refuses a delivery %s, without acting on it",
    async (_case, signature) => {
      expect(await refusal(deliver(SUBSCRIPTION, signature))).toEqual({
        status: 400,
        code: "billing:error.webhook.signatureInvalid",
      });
      expect(subscriptionStatusChangeHandler).not.toHaveBeenCalled();
    },
  );

  it("acts on a correctly signed subscription change", async () => {
    const response = await deliver(SUBSCRIPTION, sign(SUBSCRIPTION));
    expect(response.status).toBe(200);
    expect(subscriptionStatusChangeHandler).toHaveBeenCalledWith({
      id: "sub_1",
      customerId: "cus_1",
    });
  });

  it("acts on a correctly signed completed checkout", async () => {
    const checkout = event("checkout.session.completed", { id: "cs_1" });
    expect((await deliver(checkout, sign(checkout))).status).toBe(200);
    expect(checkoutStatusChangeHandler).toHaveBeenCalledWith({ id: "cs_1" });
  });

  it("acknowledges a signed event it does not handle, changing nothing", async () => {
    const other = event("invoice.created", { id: "in_1" });
    expect((await deliver(other, sign(other))).status).toBe(200);
    expect(subscriptionStatusChangeHandler).not.toHaveBeenCalled();
    expect(checkoutStatusChangeHandler).not.toHaveBeenCalled();
  });
});

const LS_SECRET = "lemon-signing-secret";
const lemonSign = (payload: string, secret = LS_SECRET) =>
  createHmac("sha256", secret).update(payload).digest("hex");

describe("Lemon Squeezy signature check (hand-written)", () => {
  const body = JSON.stringify({ meta: { event_name: "subscription_updated" } });

  const verify = async (signature: string, payload = body) => {
    const { verifySignature } =
      await import("@workspace/billing-web/lemon-squeezy/verify");
    return verifySignature(signature, LS_SECRET, payload);
  };

  it("accepts the HMAC-SHA256 of the exact body", async () => {
    await expect(verify(lemonSign(body))).resolves.toBeUndefined();
  });

  it.each([
    ["another secret", () => lemonSign(body, "someone-else")],
    ["another body", () => lemonSign(`${body} `)],
    ["a truncated signature", () => lemonSign(body).slice(0, -2)],
    ["an empty signature", () => ""],
  ])("refuses a signature made with %s", async (_case, signature) => {
    await expect(verify(signature())).rejects.toMatchObject({
      code: "billing:error.webhook.signatureInvalid",
    });
  });
});
