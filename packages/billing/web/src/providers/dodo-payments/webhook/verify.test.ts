import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY_BYTES = Buffer.from("dodo-test-webhook-signing-key");
const KEY = `whsec_${KEY_BYTES.toString("base64")}`;

vi.mock("../env", () => ({ env: { DODO_PAYMENTS_WEBHOOK_KEY: KEY } }));
// Rejected deliveries are logged as errors; keep the test output readable.
vi.mock("@workspace/shared/logger", () => ({
  logger: {
    info: vi.fn<() => void>(),
    warn: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
    debug: vi.fn<() => void>(),
  },
}));
vi.mock("../checkout", () => ({
  checkoutStatusChangeHandler: vi.fn<() => void>(),
}));
vi.mock("../subscription", () => ({
  subscriptionStatusChangeHandler: vi.fn<() => void>(),
}));
// The real client verifies signatures offline; only its credentials are faked.
vi.mock("../sdk", async () => {
  const { default: DodoPayments } = await import("dodopayments");
  const client = new DodoPayments({
    bearerToken: "test_token",
    environment: "test_mode",
  });
  return { dodoPayments: () => client };
});

const { webhookHandler } = await import("./index");
const { checkoutStatusChangeHandler } = await import("../checkout");

const NOW = Date.UTC(2026, 10, 22, 12, 0, 0);
const BODY = JSON.stringify({
  type: "payment.succeeded",
  data: { payment_id: "pay_1" },
});

/** A Standard Webhooks signature, computed here rather than with the SDK. */
const sign = (
  id: string,
  timestamp: string,
  body: string,
  keyBytes: Buffer = KEY_BYTES,
) =>
  `v1,${createHmac("sha256", keyBytes)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64")}`;

const requestFor = (
  body: string,
  overrides: Partial<
    Record<"id" | "timestamp" | "signature", string | null>
  > = {},
) => {
  const id = "msg_1";
  const timestamp = String(Math.floor(NOW / 1000));
  const values = {
    id,
    timestamp,
    signature: sign(id, timestamp, BODY),
    ...overrides,
  };
  const headers = new Headers({ "content-type": "application/json" });
  if (values.id !== null) headers.set("webhook-id", values.id);
  if (values.timestamp !== null)
    headers.set("webhook-timestamp", values.timestamp);
  if (values.signature !== null)
    headers.set("webhook-signature", values.signature);
  return new Request("https://example.test/api/billing/webhook", {
    method: "POST",
    headers,
    body,
  });
};

const INVALID = { status: 400, code: "billing:error.webhook.invalidSignature" };

describe("Dodo Payments webhook signature", () => {
  beforeEach(() => {
    vi.mocked(checkoutStatusChangeHandler).mockClear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a correctly signed request and reaches event handling (positive control)", async () => {
    // Proves the signing helper in this file produces signatures the real SDK
    // accepts, so the rejection tests below cannot pass vacuously: the
    // request is answered 200 and the payment handler runs with the id from
    // the verified body.
    const response = await webhookHandler(requestFor(BODY));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(checkoutStatusChangeHandler).toHaveBeenCalledWith({
      id: "pay_1",
    });
  });

  it("rejects a body that was changed after signing", async () => {
    const tampered = BODY.replace("payment.succeeded", "payment.failed");
    await expect(webhookHandler(requestFor(tampered))).rejects.toMatchObject(
      INVALID,
    );
    expect(checkoutStatusChangeHandler).not.toHaveBeenCalled();
  });

  it("rejects a signature made with a different key", async () => {
    const timestamp = String(Math.floor(NOW / 1000));
    const forged = sign("msg_1", timestamp, BODY, Buffer.from("another-key"));
    await expect(
      webhookHandler(requestFor(BODY, { signature: forged })),
    ).rejects.toMatchObject(INVALID);
    expect(checkoutStatusChangeHandler).not.toHaveBeenCalled();
  });

  it.each(["id", "timestamp", "signature"] as const)(
    "rejects a request with no %s header",
    async (missing) => {
      await expect(
        webhookHandler(requestFor(BODY, { [missing]: null })),
      ).rejects.toMatchObject(INVALID);
      expect(checkoutStatusChangeHandler).not.toHaveBeenCalled();
    },
  );

  it("rejects a signed request that is older than the replay window", async () => {
    const stale = String(Math.floor(NOW / 1000) - 10 * 60);
    await expect(
      webhookHandler(
        requestFor(BODY, {
          timestamp: stale,
          signature: sign("msg_1", stale, BODY),
        }),
      ),
    ).rejects.toMatchObject(INVALID);
    expect(checkoutStatusChangeHandler).not.toHaveBeenCalled();
  });
});
