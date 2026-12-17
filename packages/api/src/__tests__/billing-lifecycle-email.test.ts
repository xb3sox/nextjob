import { beforeEach, describe, expect, it, vi } from "vitest";

import { EmailTemplate } from "@workspace/email";

/**
 * The billing lifecycle emails (#523) rendered in every locale, with the
 * provider replaced so nothing is sent.
 */
interface Sent {
  to: string;
  subject: string;
  html: string;
  text: string;
}

// The provider is replaced below; its settings only need to parse.
vi.stubEnv("EMAIL_FROM", "noreply@example.test");
vi.stubEnv("NODEMAILER_HOST", "localhost");
vi.stubEnv("NODEMAILER_PORT", "2525");
vi.stubEnv("NODEMAILER_USER", "test");
vi.stubEnv("NODEMAILER_PASSWORD", "test");

const send = vi.hoisted(() => vi.fn<(email: Sent) => Promise<void>>());
vi.mock("../../../email/src/providers", () => ({ strategy: { send } }));

const { sendEmail } = await import("@workspace/email/server");

const BILLING_URL = "https://app.example.test/dashboard/settings/billing";

const sent = () => {
  const email = send.mock.calls.at(-1)?.[0];
  if (!email) throw new Error("nothing was sent");
  return email;
};

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue(undefined);
});

describe("trial-ending email", () => {
  it.each([
    ["en", "Your free trial ends soon", "December 24, 2026"],
    ["es", "Tu prueba gratuita termina pronto", "24 de diciembre de 2026"],
    ["ar", "تنتهي فترتك التجريبية المجانية قريبًا", "2026"],
  ])("renders in %s", async (locale, subject, date) => {
    await sendEmail({
      to: "billing@example.test",
      template: EmailTemplate.TRIAL_ENDING,
      locale,
      variables: {
        trialEndsAt: "2026-12-24T00:00:00.000Z",
        billingUrl: BILLING_URL,
      },
    });
    const email = sent();
    expect(email.subject).toBe(subject);
    expect(email.text).toContain(date);
    expect(email.html).toContain(BILLING_URL);
    expect(email.text).not.toMatch(/email\.trialEnding\.|\{\{/);
  });
});

describe("payment-failed email", () => {
  it.each([
    ["en", "We could not take your payment", "$19.00"],
    ["es", "No pudimos procesar tu pago", "19,00"],
    ["ar", "تعذّر علينا تحصيل دفعتك", "US$"],
  ])("renders in %s", async (locale, subject, amount) => {
    await sendEmail({
      to: "billing@example.test",
      template: EmailTemplate.PAYMENT_FAILED,
      locale,
      variables: {
        amountDue: 1900,
        currency: "usd",
        nextAttemptAt: "2026-12-20T00:00:00.000Z",
        billingUrl: BILLING_URL,
      },
    });
    const email = sent();
    expect(email.subject).toBe(subject);
    expect(email.text).toContain(amount);
    expect(email.html).toContain(BILLING_URL);
    expect(email.text).not.toMatch(/email\.paymentFailed\.|\{\{/);
  });

  it("uses the currency's own minor unit", async () => {
    await sendEmail({
      to: "billing@example.test",
      template: EmailTemplate.PAYMENT_FAILED,
      locale: "en",
      variables: {
        amountDue: 1900,
        currency: "jpy",
        nextAttemptAt: null,
        billingUrl: BILLING_URL,
      },
    });
    expect(sent().text).toContain("¥1,900");
    expect(sent().text).not.toContain("try again");
  });

  it("reads ISK as Stripe sends it (two decimals), not as Intl does", async () => {
    await sendEmail({
      to: "billing@example.test",
      template: EmailTemplate.PAYMENT_FAILED,
      locale: "en",
      variables: {
        amountDue: 190_000,
        currency: "isk",
        nextAttemptAt: null,
        billingUrl: BILLING_URL,
      },
    });
    expect(sent().text).toMatch(/ISK\s1,900\b/);
  });
});
