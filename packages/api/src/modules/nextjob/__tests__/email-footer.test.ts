import { beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmailChecked } from "@workspace/email/server";

const send = vi.hoisted(() => {
  // Placeholder transport settings: the provider below is mocked.
  vi.stubEnv("EMAIL_FROM", "digest@example.test");
  vi.stubEnv("NODEMAILER_HOST", "localhost");
  vi.stubEnv("NODEMAILER_PORT", "1025");
  vi.stubEnv("NODEMAILER_USER", "test");
  vi.stubEnv("NODEMAILER_PASSWORD", "test");
  vi.stubEnv("EMAIL_POSTAL_ADDRESS", "1 Example Street, Testville");
  return vi.fn<(input: { html: string; text: string }) => Promise<void>>();
});
vi.mock("../../../../../email/src/providers", () => ({ strategy: { send } }));

const DIGEST = {
  newMatches: [],
  followUpsDue: [],
  upcomingInterviews: [],
  dashboardUrl: "https://nextjob.example/dashboard",
};

const renderDigest = async (locale = "en") => {
  await sendEmailChecked({
    to: "candidate@example.test",
    template: "daily-digest",
    locale,
    variables: DIGEST,
  });
  const html = send.mock.calls.at(-1)?.[0].html ?? "";
  return html;
};

/** Issue #521: emails link to NextJob, and the digest can be turned off. */
describe("email footer", () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue();
  });

  it("links to the NextJob site, never the kit's", async () => {
    const html = await renderDigest();
    expect(html).not.toContain("turbostarter.dev");
    expect(html).toContain('href="https://nextjob.example"');
  });

  it("gives the digest an unsubscribe link to the notification settings", async () => {
    const html = await renderDigest();
    expect(html).toContain(
      'href="https://nextjob.example/dashboard/settings#notifications"',
    );
    expect(html).toContain("Unsubscribe from the daily digest");
  });

  it("prints the configured postal address", async () => {
    expect(await renderDigest()).toContain("1 Example Street, Testville");
  });

  it("translates the unsubscribe link", async () => {
    const html = await renderDigest("es");
    expect(html).not.toContain("Unsubscribe from the daily digest");
  });
});
