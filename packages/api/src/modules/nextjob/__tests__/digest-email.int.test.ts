import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { toSafeEmailError } from "@workspace/email/deliver";

import {
  approveApplicationForSubmission,
  createOrPrepareApplication,
  recordApplicationSubmission,
} from "../applications-service";
import {
  claimDigestSend,
  giveBackUnsentClaim,
  loadDigestEmailAddress,
  releaseDigestClaim,
  runDailyDigest,
} from "../digest-service";
import { getUserStore, resetStoreForTesting } from "../store";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

const sendEmail = vi.hoisted(() =>
  vi.fn<(input: unknown) => Promise<{ status: "sent" | "cancelled" }>>(),
);
vi.mock("@workspace/email/server", () => ({ sendEmailChecked: sendEmail }));

/**
 * The digest by email against a real PostgreSQL (M3f): opt-in, to the
 * verified account address only, once a day, never twice after a send
 * whose outcome is unknown. Runs only with NEXTJOB_TEST_DATABASE_URL
 * pointing at a disposable, migrated database; test users are deleted
 * afterwards.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

interface SentEmail {
  to: string;
  template: string;
  locale?: string;
}

const isSentEmail = (value: unknown): value is SentEmail =>
  typeof value === "object" &&
  value !== null &&
  "to" in value &&
  typeof value.to === "string";

/** The last check the digest passes to the email package, if any. */
const readBeforeSend = (input: unknown): (() => Promise<boolean>) | null => {
  if (typeof input !== "object" || input === null || !("beforeSend" in input)) {
    return null;
  }
  const { beforeSend } = input;
  return typeof beforeSend === "function"
    ? async () => Boolean(await Reflect.apply(beforeSend, input, []))
    : null;
};

/** Changes saved while the email is being built, before it goes out. */
const LATE_CHANGES = {
  "turned the email off": async (userId: string) => {
    const { db } = await import("@workspace/db/server");
    const { notificationState } = await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    await db
      .update(notificationState)
      .set({ emailEnabled: false })
      .where(eq(notificationState.userId, userId));
  },
  "withdrew processing consent": async (userId: string) => {
    const { db } = await import("@workspace/db/server");
    const { privacyConsent } = await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    await db
      .update(privacyConsent)
      .set({ dataProcessingConsent: false })
      .where(eq(privacyConsent.userId, userId));
  },
  "changed the account address": async (userId: string) => {
    const { db } = await import("@workspace/db/server");
    const { user } = await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    await db
      .update(user)
      .set({ email: `moved-${userId}@example.test` })
      .where(eq(user.id, userId));
  },
} as const;

const lastDigestSentAt = async (userId: string): Promise<Date | null> => {
  const { db } = await import("@workspace/db/server");
  const { notificationState } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const [row] = await db
    .select({ sentAt: notificationState.lastDigestSentAt })
    .from(notificationState)
    .where(eq(notificationState.userId, userId));
  return row?.sentAt ?? null;
};

describe.skipIf(!TEST_DATABASE_URL)("digest by email (M3f)", () => {
  const userIds: string[] = [];

  const emailsTo = (address: string): SentEmail[] =>
    sendEmail.mock.calls
      .map(([input]) => input)
      .filter(isSentEmail)
      .filter((input) => input.to === address);

  /**
   * A candidate whose workspace has a follow-up due (so the digest has
   * content), with processing consent, and quiet hours turned off so the
   * run does not depend on the time of day.
   */
  const createCandidate = async (
    options: {
      emailVerified?: boolean;
      emailEnabled?: boolean;
      locale?: "en" | "ar" | "es";
    } = {},
  ): Promise<{ userId: string; email: string }> => {
    const { db } = await import("@workspace/db/server");
    const { notificationState, privacyConsent, user } =
      await import("@workspace/db/schema");
    const { eq } = await import("@workspace/db");
    const userId = `it-${randomUUID()}`;
    const email = `${userId}@example.test`;
    await db.insert(user).values({
      id: userId,
      name: "Digest Email Test",
      email,
      emailVerified: options.emailVerified ?? true,
    });
    userIds.push(userId);

    await runWithWorkspace(userId, async () => {
      const { application } = createOrPrepareApplication(userId, {
        jobId: "job-remotive-101",
        language: "en",
      });
      approveApplicationForSubmission(userId, {
        applicationId: application.id,
      });
      await commitWorkspaceChange(userId, () => {
        recordApplicationSubmission(userId, {
          applicationId: application.id,
          hasConfirmationSignal: true,
          confirmationCode: "CONF-DIGEST-1",
          confirmationText: "Application received",
          submittedUrl: "https://jobs.example.test/apply/digest-1",
        });
        const stored = getUserStore(userId).applications.find(
          (app) => app.id === application.id,
        );
        if (stored) {
          stored.followUpDueAt = new Date(Date.now() - 60_000).toISOString();
        }
      });
    });

    await db
      .update(notificationState)
      .set({
        digestEnabled: true,
        pushEnabled: false,
        emailEnabled: options.emailEnabled ?? true,
        quietHoursStart: "00:00",
        quietHoursEnd: "00:00",
        locale: options.locale ?? null,
      })
      .where(eq(notificationState.userId, userId));
    await db.insert(privacyConsent).values({
      userId,
      dataProcessingConsent: true,
      aiAnalysisConsent: false,
      autoApplyConsent: false,
    });
    return { userId, email };
  };

  beforeAll(() => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
  });

  beforeEach(() => {
    resetStoreForTesting();
    sendEmail.mockReset();
    sendEmail.mockResolvedValue({ status: "sent" });
    // Other candidates in the shared test database may have phones: no
    // push leaves the test.
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response("refused", { status: 400 })),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    if (userIds.length > 0) {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const { inArray } = await import("@workspace/db");
      await db.delete(user).where(inArray(user.id, userIds));
    }
    delete process.env.DATABASE_URL;
  });

  it("sends one email a day to the verified address, in the settings language", async () => {
    const { userId, email } = await createCandidate({ locale: "es" });

    await runDailyDigest();
    expect(emailsTo(email)).toEqual([
      expect.objectContaining({ template: "daily-digest", locale: "es" }),
    ]);
    expect(await lastDigestSentAt(userId)).not.toBeNull();

    // The next hourly run the same day sends nothing more.
    resetStoreForTesting();
    await runDailyDigest();
    expect(emailsTo(email)).toHaveLength(1);
  });

  it("sends nothing unless the candidate turned email on", async () => {
    const { userId, email } = await createCandidate({ emailEnabled: false });
    await runDailyDigest();
    expect(emailsTo(email)).toEqual([]);
    expect(await lastDigestSentAt(userId)).toBeNull();
  });

  it("sends nothing to an unverified address and gives the claim back", async () => {
    const { userId, email } = await createCandidate({ emailVerified: false });
    await runDailyDigest();
    expect(emailsTo(email)).toEqual([]);
    expect(await lastDigestSentAt(userId)).toBeNull();
  });

  it("keeps the claim after a failed send, so it is never sent twice", async () => {
    const { userId, email } = await createCandidate();
    sendEmail.mockRejectedValue(new Error("SMTP connection lost"));

    await runDailyDigest();
    expect(emailsTo(email)).toHaveLength(1);
    expect(await lastDigestSentAt(userId)).not.toBeNull();

    resetStoreForTesting();
    await runDailyDigest();
    expect(emailsTo(email)).toHaveLength(1);
  });

  it.each(Object.entries(LATE_CHANGES))(
    "cancels the email when the candidate %s while it was being built",
    async (_change, applyChange) => {
      const { userId, email } = await createCandidate();
      const transported: unknown[] = [];
      sendEmail.mockImplementation(async (input) => {
        await applyChange(userId);
        const beforeSend = readBeforeSend(input);
        if (beforeSend && !(await beforeSend())) {
          return { status: "cancelled" };
        }
        transported.push(input);
        return { status: "sent" };
      });

      await runDailyDigest();
      expect(emailsTo(email)).toHaveLength(1);
      expect(transported).toEqual([]);
      // Not sent: the claim is given back.
      expect(await lastDigestSentAt(userId)).toBeNull();
    },
  );

  it("sends when nothing changed before the last check", async () => {
    const { userId } = await createCandidate();
    const transported: unknown[] = [];
    sendEmail.mockImplementation(async (input) => {
      const beforeSend = readBeforeSend(input);
      if (beforeSend && !(await beforeSend())) {
        return { status: "cancelled" };
      }
      transported.push(input);
      return { status: "sent" };
    });
    await runDailyDigest();
    expect(
      transported.filter(isSentEmail).map(({ template }) => template),
    ).toContain("daily-digest");
    expect(await lastDigestSentAt(userId)).not.toBeNull();
  });

  it("gives the claim back when the email failed before reaching the provider", async () => {
    const { userId } = await createCandidate();
    sendEmail.mockRejectedValue(
      toSafeEmailError("daily-digest", "render", new Error("template bug")),
    );
    await runDailyDigest();
    expect(await lastDigestSentAt(userId)).toBeNull();
  });

  it("gives an unsent email's claim back even when the first release fails", async () => {
    const { userId } = await createCandidate();
    const claimedAt = new Date().toISOString();
    expect(await claimDigestSend(userId, null, claimedAt)).toBe(true);
    expect(await lastDigestSentAt(userId)).not.toBeNull();

    let attempts = 0;
    const flakyRelease = async () => {
      attempts += 1;
      // The database is briefly unreachable on the first attempt.
      return attempts === 1
        ? false
        : releaseDigestClaim(userId, null, claimedAt);
    };
    expect(await giveBackUnsentClaim(userId, flakyRelease, 0)).toBe(true);
    expect(attempts).toBe(2);
    expect(await lastDigestSentAt(userId)).toBeNull();
  });

  it("reads only a verified address of a real account", async () => {
    const { db } = await import("@workspace/db/server");
    const { user } = await import("@workspace/db/schema");
    const { userId: verified, email } = await createCandidate();
    expect(await loadDigestEmailAddress(verified)).toBe(email);

    const anonymous = `it-${randomUUID()}`;
    await db.insert(user).values({
      id: anonymous,
      name: "Anonymous",
      email: `${anonymous}@example.test`,
      emailVerified: true,
      isAnonymous: true,
    });
    userIds.push(anonymous);
    expect(await loadDigestEmailAddress(anonymous)).toBeNull();
    expect(await loadDigestEmailAddress(`it-${randomUUID()}`)).toBeNull();
  });
});
