import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "polar_test_webhook_secret";

vi.mock("../env", () => ({ env: { POLAR_WEBHOOK_SECRET: SECRET } }));
// A verified event would call the Polar API and the database; these tests
// are about the signature check in front of them.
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

const { webhookHandler } = await import("./index");
const { validateEvent, WebhookVerificationError } =
  await import("@polar-sh/sdk/webhooks");

const NOW = Date.UTC(2026, 10, 22, 12, 0, 0);
const BODY = JSON.stringify({
  type: "subscription.created",
  data: { id: "s1" },
});

/**
 * A Standard Webhooks signature, computed here rather than with the SDK.
 * Polar base64-encodes the secret string before handing it to the library,
 * so the signing key is the secret's own bytes.
 */
const sign = (id: string, timestamp: string, body: string, secret = SECRET) =>
  `v1,${createHmac("sha256", Buffer.from(secret, "utf8"))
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

describe("Polar webhook signature", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("produces signatures the real Polar SDK accepts (positive control)", () => {
    // The SDK verifies the signature first and parses the event after. The
    // body here is not a full Polar event, so parsing fails, but a failure
    // that is not a WebhookVerificationError means verification succeeded.
    // That shows the signing helper in this file is right, so the rejection
    // tests below cannot pass vacuously.
    const request = requestFor(BODY);
    let thrown: unknown;
    try {
      validateEvent(
        BODY,
        Object.fromEntries(request.headers.entries()),
        SECRET,
      );
    } catch (error) {
      thrown = error;
    }
    expect(thrown instanceof WebhookVerificationError).toBe(false);
  });

  it("does not report a correctly signed request as a signature failure", async () => {
    await expect(webhookHandler(requestFor(BODY))).rejects.not.toMatchObject(
      INVALID,
    );
  });

  it("rejects a body that was changed after signing", async () => {
    const tampered = BODY.replace(
      "subscription.created",
      "subscription.revoked",
    );
    await expect(webhookHandler(requestFor(tampered))).rejects.toMatchObject(
      INVALID,
    );
  });

  it("rejects a signature made with a different secret", async () => {
    const timestamp = String(Math.floor(NOW / 1000));
    const forged = sign("msg_1", timestamp, BODY, "another_secret");
    await expect(
      webhookHandler(requestFor(BODY, { signature: forged })),
    ).rejects.toMatchObject(INVALID);
  });

  it.each(["id", "timestamp", "signature"] as const)(
    "rejects a request with no %s header",
    async (missing) => {
      await expect(
        webhookHandler(requestFor(BODY, { [missing]: null })),
      ).rejects.toMatchObject(INVALID);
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
  });
});
