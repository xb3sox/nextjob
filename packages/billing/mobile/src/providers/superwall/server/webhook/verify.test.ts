import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET_BYTES = Buffer.from("superwall-test-signing-key-bytes");
const SECRET = `whsec_${SECRET_BYTES.toString("base64")}`;

vi.mock("../env", () => ({ env: { SUPERWALL_WEBHOOK_SECRET: SECRET } }));

const { verifySignature } = await import("./verify");

const NOW = Date.UTC(2026, 10, 22, 12, 0, 0);
const BODY = JSON.stringify({ type: "initial_purchase", data: { id: "e1" } });

/** A Svix-style signature, computed here rather than with the code under test. */
const sign = (
  id: string,
  timestamp: string,
  body: string,
  key: Buffer = SECRET_BYTES,
) =>
  `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

const headersFor = (
  overrides: Partial<Record<"id" | "timestamp" | "signature", string | null>>,
  body = BODY,
) => {
  const id = "msg_1";
  const timestamp = String(Math.floor(NOW / 1000));
  const values = {
    id,
    timestamp,
    signature: sign(id, timestamp, body),
    ...overrides,
  };
  const headers = new Headers();
  if (values.id !== null) headers.set("svix-id", values.id);
  if (values.timestamp !== null)
    headers.set("svix-timestamp", values.timestamp);
  if (values.signature !== null)
    headers.set("svix-signature", values.signature);
  return headers;
};

describe("Superwall webhook signature", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a correctly signed delivery", async () => {
    await expect(
      verifySignature(headersFor({}), BODY),
    ).resolves.toBeUndefined();
  });

  it("rejects a body that was changed after signing", async () => {
    const tampered = BODY.replace("initial_purchase", "cancellation");
    await expect(
      verifySignature(headersFor({}), tampered),
    ).rejects.toMatchObject({
      status: 400,
      code: "billing:error.webhook.invalidSignature",
    });
  });

  it("rejects a signature made with a different secret", async () => {
    const timestamp = String(Math.floor(NOW / 1000));
    const forged = sign("msg_1", timestamp, BODY, Buffer.from("another-key"));
    await expect(
      verifySignature(headersFor({ signature: forged }), BODY),
    ).rejects.toMatchObject({
      code: "billing:error.webhook.invalidSignature",
    });
  });

  it("rejects when the message id differs from the one that was signed", async () => {
    await expect(
      verifySignature(headersFor({ id: "msg_other" }), BODY),
    ).rejects.toMatchObject({
      code: "billing:error.webhook.invalidSignature",
    });
  });

  it.each(["id", "timestamp", "signature"] as const)(
    "rejects a delivery with no %s header",
    async (missing) => {
      await expect(
        verifySignature(headersFor({ [missing]: null }), BODY),
      ).rejects.toMatchObject({
        status: 400,
        code: "billing:error.webhook.signatureNotFound",
      });
    },
  );

  it("rejects a signed delivery that is older than the replay window", async () => {
    const stale = String(Math.floor(NOW / 1000) - 6 * 60);
    await expect(
      verifySignature(
        headersFor({ timestamp: stale, signature: sign("msg_1", stale, BODY) }),
        BODY,
      ),
    ).rejects.toMatchObject({ code: "billing:error.webhook.timestampInvalid" });
  });

  it("rejects a signed delivery from the future", async () => {
    const future = String(Math.floor(NOW / 1000) + 6 * 60);
    await expect(
      verifySignature(
        headersFor({
          timestamp: future,
          signature: sign("msg_1", future, BODY),
        }),
        BODY,
      ),
    ).rejects.toMatchObject({ code: "billing:error.webhook.timestampInvalid" });
  });

  it("accepts a delivery just inside the replay window", async () => {
    const edge = String(Math.floor(NOW / 1000) - 4 * 60);
    await expect(
      verifySignature(
        headersFor({ timestamp: edge, signature: sign("msg_1", edge, BODY) }),
        BODY,
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects a timestamp that is not a number", async () => {
    await expect(
      verifySignature(headersFor({ timestamp: "yesterday" }), BODY),
    ).rejects.toMatchObject({ code: "billing:error.webhook.timestampInvalid" });
  });

  it("accepts when any one of several space-separated signatures is valid", async () => {
    const timestamp = String(Math.floor(NOW / 1000));
    const good = sign("msg_1", timestamp, BODY);
    const bad = sign("msg_1", timestamp, BODY, Buffer.from("rotated-old-key"));
    await expect(
      verifySignature(headersFor({ signature: `${bad} ${good}` }), BODY),
    ).resolves.toBeUndefined();
  });

  it("rejects a signature with the wrong version prefix", async () => {
    const timestamp = String(Math.floor(NOW / 1000));
    const v2 = sign("msg_1", timestamp, BODY).replace("v1,", "v2,");
    await expect(
      verifySignature(headersFor({ signature: v2 }), BODY),
    ).rejects.toMatchObject({
      code: "billing:error.webhook.invalidSignature",
    });
  });
});
