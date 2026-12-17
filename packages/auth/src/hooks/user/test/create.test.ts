import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EmailTemplate } from "@workspace/email";

vi.mock("@workspace/email/server", () => ({
  sendEmail: vi.fn<(input: unknown) => Promise<void>>(async () => undefined),
}));

const { sendEmail } = await import("@workspace/email/server");
const { create } = await import("../create");

const now = new Date();
const newUser = {
  id: "new-user",
  name: "New User",
  email: "new@example.test",
  emailVerified: false,
  createdAt: now,
  updatedAt: now,
};

const requestIn = (locale: string) =>
  new Request("http://localhost:3000/api/auth/sign-up/email", {
    headers: { cookie: `NEXT_LOCALE=${locale}`, "accept-language": locale },
  });

describe("user create hook: welcome email", () => {
  beforeEach(() => {
    vi.mocked(sendEmail).mockClear();
    vi.stubEnv("URL", "https://nextjob.example");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends one welcome email per new account, in the request's language", async () => {
    await create.after(newUser, { request: requestIn("es") });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "new@example.test",
        template: EmailTemplate.WELCOME,
        locale: "es",
      }),
    );
  });

  it("links to the role and CV starting points, and nothing else about the candidate", async () => {
    await create.after(newUser, null);

    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          roleUrl: "https://nextjob.example/dashboard/jobs",
          cvUrl: "https://nextjob.example/dashboard/career",
        },
      }),
    );
  });

  it("skips guest (anonymous) accounts", async () => {
    await create.after({ ...newUser, isAnonymous: true }, null);

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("never builds links from the request's host when no app URL is set", async () => {
    vi.stubEnv("URL", "");
    await create.after(newUser, { request: requestIn("en") });

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("hands the send to Better Auth's background runner so sign-up does not wait", async () => {
    const runInBackground = vi.fn<(task: Promise<unknown>) => void>();
    // A send that never finishes: the hook must still return.
    vi.mocked(sendEmail).mockImplementationOnce(
      () => new Promise<void>(() => undefined),
    );

    await create.after(newUser, {
      request: requestIn("en"),
      context: { runInBackground },
    });

    expect(runInBackground).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(runInBackground.mock.calls[0]?.[0]).toBeInstanceOf(Promise);
  });

  it("swallows a failed send handed to the background runner", async () => {
    const runInBackground = vi.fn<(task: Promise<unknown>) => void>();
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("provider down"));

    await create.after(newUser, { context: { runInBackground } });

    await expect(runInBackground.mock.calls[0]?.[0]).resolves.toBeUndefined();
  });

  it("never fails the sign-up when the email cannot be sent", async () => {
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("provider down"));

    await expect(create.after(newUser, null)).resolves.toBeUndefined();
  });
});
