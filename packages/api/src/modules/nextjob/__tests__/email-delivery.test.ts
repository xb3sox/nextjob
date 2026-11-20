import { describe, expect, it, vi } from "vitest";

import {
  deliverEmail,
  isSafeEmailError,
  toSafeEmailError,
} from "@workspace/email/deliver";

import { giveBackUnsentClaim } from "../digest-service";

const ADDRESS = "candidate@example.test";

/** A provider error the way SMTP clients report a refused recipient. */
const providerError = (): Error =>
  Object.assign(new Error(`550 5.1.1 <${ADDRESS}>: Recipient rejected`), {
    code: "EENVELOPE",
    response: `550 5.1.1 <${ADDRESS}>: Recipient rejected`,
    rejected: [ADDRESS],
    envelope: { to: [ADDRESS] },
  });

describe("email errors carry no personal data", () => {
  it("keeps the template, stage and code, and nothing of the original", () => {
    const safe = toSafeEmailError("daily-digest", "send", providerError());
    expect(safe).toMatchObject({
      name: "EmailSendError",
      stage: "send",
      code: "EENVELOPE",
    });
    expect(safe.message).toBe("Email daily-digest failed at send (EENVELOPE)");
    expect(safe.cause).toBeUndefined();
    expect(JSON.stringify(safe)).not.toContain(ADDRESS);
    expect(Object.values(safe).join(" ")).not.toContain(ADDRESS);
  });

  it("replaces a code that is not a plain identifier", () => {
    const odd = Object.assign(new Error("x"), { code: `bad <${ADDRESS}>` });
    expect(toSafeEmailError("daily-digest", "send", odd).code).toBe(
      "EMAIL_SEND_FAILED",
    );
    expect(toSafeEmailError("daily-digest", "send", "boom").code).toBe(
      "EMAIL_SEND_FAILED",
    );
  });

  it("recognizes its own errors only", () => {
    expect(
      isSafeEmailError(toSafeEmailError("daily-digest", "check", null)),
    ).toBe(true);
    expect(isSafeEmailError(providerError())).toBe(false);
  });
});

const steps = () => {
  const order: string[] = [];
  return {
    order,
    render: vi.fn<() => Promise<string>>(async () => {
      order.push("render");
      return "built";
    }),
    transport: vi.fn<(rendered: string) => Promise<void>>(async () => {
      order.push("transport");
    }),
  };
};

describe("delivering an email", () => {
  it("runs the last check after building and right before the transport", async () => {
    const { order, render, transport } = steps();
    const result = await deliverEmail({
      template: "daily-digest",
      render,
      beforeSend: async () => {
        order.push("check");
        return true;
      },
      transport,
    });
    expect(result).toEqual({ status: "sent" });
    expect(order).toEqual(["render", "check", "transport"]);
  });

  it("does not hand a cancelled email to the transport", async () => {
    const { render, transport } = steps();
    const result = await deliverEmail({
      template: "daily-digest",
      render,
      beforeSend: async () => false,
      transport,
    });
    expect(result).toEqual({ status: "cancelled" });
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    ["render", { render: () => Promise.reject(providerError()) }],
    ["check", { beforeSend: () => Promise.reject(providerError()) }],
    ["send", { transport: () => Promise.reject(providerError()) }],
  ] as const)(
    "reports a failure at %s without the address",
    async (stage, failing) => {
      const { render, transport } = steps();
      const error = await deliverEmail({
        template: "daily-digest",
        render,
        beforeSend: async () => true,
        transport,
        ...failing,
      }).catch((caught: unknown) => caught);
      expect(isSafeEmailError(error) && error.stage).toBe(stage);
      expect(String(error)).not.toContain(ADDRESS);
    },
  );
});

describe("giving back the claim of an unsent digest", () => {
  it("gives it back on the first try when the database answers", async () => {
    const release = vi.fn<() => Promise<boolean>>(async () => true);
    expect(await giveBackUnsentClaim("user", release, 0)).toBe(true);
    expect(release).toHaveBeenCalledOnce();
  });

  it("retries a failed release", async () => {
    const release = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    expect(await giveBackUnsentClaim("user", release, 0)).toBe(true);
    expect(release).toHaveBeenCalledTimes(3);
  });

  it("reports a release that keeps failing instead of treating it as done", async () => {
    const release = vi.fn<() => Promise<boolean>>(async () => false);
    expect(await giveBackUnsentClaim("user", release, 0)).toBe(false);
    expect(release).toHaveBeenCalledTimes(3);
  });
});
