import { logger } from "@workspace/shared/logger";

import {
  isValidTimeZone,
  NOTIFICATION_LOCALES as NOTIFICATION_LOCALE_LIST,
} from "../../schema/nextjob";
import { followUpStageOf } from "./applications-service";
import { listJobsWithFitForUser } from "./jobs-service";
import { getDigestDashboardUrl } from "./network-service";
import { areRemindersPaused } from "./offer-service";
import {
  getCandidateConsent,
  readCandidateConsentNow,
} from "./privacy-service";
import { getUserStore, listAllUserStores } from "./store";

import type {
  followUpReminderItemSchema,
  NOTIFICATION_LOCALES,
  upcomingInterviewItemSchema,
} from "../../schema/nextjob";
import type { NotificationState, UserCareerStore } from "./store";
import type * as z from "zod";

/**
 * Minimum overall fit score for a job to be announced in the daily digest.
 */
const DIGEST_MIN_OVERALL_SCORE = 70;

/** At most five new matches are surfaced per digest. */
const DIGEST_MAX_NEW_MATCHES = 5;

/** Default lookback for first-run digests (no prior `lastDigestSentAt`). */
const DIGEST_LOOKBACK_MS = 24 * 60 * 60 * 1000;
/**
 * The digest job runs every hour so each phone can get it in its first hour
 * outside quiet hours; this spacing keeps it to one digest a day per phone
 * (shorter than a day so the send time can move with the hourly run's
 * jitter without skipping a day).
 */
const DIGEST_MIN_INTERVAL_MS = 20 * 60 * 60 * 1000;

/** Whether the candidate's next digest may go out at `nowMs`. */
export const isDigestDue = (
  lastDigestSentAt: string | null,
  nowMs: number,
): boolean => {
  const lastMs = lastDigestSentAt
    ? new Date(lastDigestSentAt).getTime()
    : Number.NaN;
  return !Number.isFinite(lastMs) || nowMs - lastMs >= DIGEST_MIN_INTERVAL_MS;
};

/** Matches older than this are stale even when no digest reached the user. */
const DIGEST_MAX_CATCH_UP_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Where a digest's new matches start: the last delivered digest, however
 * long ago (bounded by DIGEST_MAX_CATCH_UP_MS). A run that delivered
 * nothing releases its claim and leaves lastDigestSentAt where it was, so
 * the matches it held are offered again instead of aging out of a fixed
 * window. The first digest looks back DIGEST_LOOKBACK_MS.
 */
export const digestWindowStartMs = (
  lastDigestSentAt: string | null,
  nowMs: number,
): number => {
  const lastMs = lastDigestSentAt
    ? new Date(lastDigestSentAt).getTime()
    : Number.NaN;
  if (!Number.isFinite(lastMs)) {
    return nowMs - DIGEST_LOOKBACK_MS;
  }
  return Math.max(lastMs, nowMs - DIGEST_MAX_CATCH_UP_MS);
};

/** Interviews starting within the next 7 days are included in the digest. */
const DIGEST_INTERVIEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";

/** Expo push API accepts at most 100 messages per HTTP request. */
const EXPO_PUSH_BATCH_SIZE = 100;

type NotificationLocale = (typeof NOTIFICATION_LOCALES)[number];

/** Push title and body per notification language. */
const DIGEST_PUSH_COPY: Record<
  NotificationLocale,
  { title: string; body: (matches: number, followUps: number) => string }
> = {
  en: {
    title: "New matches on NextJob",
    body: (matches, followUps) =>
      `New strong matches: ${matches} · Follow-ups due: ${followUps}`,
  },
  ar: {
    title: "مطابقات جديدة على NextJob",
    body: (matches, followUps) =>
      `مطابقات قوية جديدة: ${matches} · متابعات مستحقة: ${followUps}`,
  },
  es: {
    title: "Nuevas coincidencias en NextJob",
    body: (matches, followUps) =>
      `Coincidencias fuertes nuevas: ${matches} · Seguimientos pendientes: ${followUps}`,
  },
};

/** A phone the digest can go to, with what it last reported. */
export interface DigestDevice {
  token: string;
  timeZone: string | null;
  locale: NotificationLocale | null;
  /** When this phone last got a digest; null if never. */
  lastDigestSentAt: string | null;
}

type DigestSettings = Pick<
  NotificationState,
  "timeZone" | "locale" | "quietHoursStart" | "quietHoursEnd"
>;

type CurrentDigestSettings = DigestSettings &
  Pick<NotificationState, "pushEnabled" | "emailEnabled">;

/**
 * The devices outside quiet hours right now. Each device is judged on its
 * own wall clock: the zone the candidate chose in settings, else the zone
 * that phone reported, else UTC. A phone in another zone is never woken
 * by a sibling's daytime.
 */
export const devicesOutsideQuietHours = (
  devices: readonly DigestDevice[],
  settings: DigestSettings,
  now: Date,
): DigestDevice[] =>
  devices.filter(
    (device) =>
      !isWithinQuietHours(
        formatHmInZone(now, settings.timeZone ?? device.timeZone),
        settings.quietHoursStart,
        settings.quietHoursEnd,
      ),
  );

/**
 * Sends one phone its digest in its language: the one chosen in settings,
 * else the one the phone reported, else English.
 */
/** @internal Exported for tests. */
export const sendDevicePush = (
  device: DigestDevice,
  settingsLocale: NotificationLocale | null,
  digest: { newMatches: readonly unknown[]; followUpsDue: readonly unknown[] },
): Promise<PushOutcome> => {
  const text = digestPushText(settingsLocale ?? device.locale ?? "en", digest);
  return sendExpoPush([device.token], text.title, text.body, {
    channelId: "default",
  });
};

/** The digest push in the candidate's language (English when unknown). */
export const digestPushText = (
  locale: NotificationLocale | null | undefined,
  // Only the counts are written.
  digest: { newMatches: readonly unknown[]; followUpsDue: readonly unknown[] },
): { title: string; body: string } => {
  const copy = DIGEST_PUSH_COPY[locale ?? "en"];
  return {
    title: copy.title,
    body: copy.body(digest.newMatches.length, digest.followUpsDue.length),
  };
};

export interface DigestNewMatch {
  jobId: string;
  title: string;
  company: string;
  overallScore: number;
  sourceUrl: string;
  sourceName?: string;
  eligibilityUnverified?: boolean;
}

export interface UserDigest {
  newMatches: DigestNewMatch[];
  followUpsDue: z.infer<typeof followUpReminderItemSchema>[];
  upcomingInterviews: z.infer<typeof upcomingInterviewItemSchema>[];
  hasContent: boolean;
}

export interface DailyDigestRunResult {
  sent: number;
  skipped: number;
  errors: number;
  /** True when this invocation returned early because another run is in flight. */
  overlapped?: boolean;
}

export interface SendDigestEmailInput {
  userId: string;
  email: string;
  locale?: "en" | "ar" | "es";
  digest: UserDigest;
}

// ---------------------------------------------------------------------------
// Digest content assembly
// ---------------------------------------------------------------------------

/**
 * Assembles the daily digest content for one candidate (pure read; no send):
 * - `newMatches`: eligible + active jobs with `overallScore >= 70` posted
 *   since the last digest (`lastSentAt`, by default the account's; see
 *   digestWindowStartMs), top 5 by score.
 * - `followUpsDue`: applications with `followUpDueAt <= now` in actionable
 *   submission states (`Confirmed`, `Interview`, `Submission Uncertain`).
 * - `upcomingInterviews`: scheduled interviews within the next 7 days.
 */
export const buildDigestForUser = (
  userId: string,
  lastSentAt?: string | null,
): UserDigest => {
  const store = getUserStore(userId);
  const nowMs = Date.now();
  const windowStartMs = digestWindowStartMs(
    lastSentAt === undefined
      ? store.notificationState.lastDigestSentAt
      : lastSentAt,
    nowMs,
  );

  const newMatches = listJobsWithFitForUser(userId)
    .filter(
      (job) =>
        job.status === "active" &&
        (job.eligibilityStatus === "eligible" ||
          (job.lastVerifiedAt &&
            job.eligibilityStatus === "unknown" &&
            job.sourceLocationMatched === true &&
            !store.preferences.requiresSponsorship &&
            (!store.preferences.workModes.length ||
              store.preferences.workModes.includes("any") ||
              (job.workMode !== "any" &&
                store.preferences.workModes.includes(job.workMode))))) &&
        job.overallScore >= DIGEST_MIN_OVERALL_SCORE &&
        Date.parse(job.firstSeenAt ?? job.postedAt ?? "") >= windowStartMs,
    )
    .sort((a, b) => b.overallScore - a.overallScore)
    .slice(0, DIGEST_MAX_NEW_MATCHES)
    .map((job) => ({
      jobId: job.id,
      title: job.title,
      company: job.company,
      overallScore: job.overallScore,
      sourceUrl: job.sourceUrl,
      ...(job.lastVerifiedAt && {
        sourceName: job.sourceName,
        eligibilityUnverified: job.eligibilityStatus === "unknown",
      }),
    }));

  // An accepted offer can pause every other follow-up without deleting it.
  const remindersPaused = areRemindersPaused(store.applications);
  const followUpsDue = store.applications
    .filter(
      (application) =>
        !remindersPaused &&
        application.followUpDueAt !== null &&
        new Date(application.followUpDueAt).getTime() <= nowMs &&
        followUpStageOf(application.uiStatus) !== null,
    )
    .map((application) => ({
      applicationId: application.id,
      company: application.company,
      roleTitle: application.roleTitle,
      dueAt: application.followUpDueAt,
      daysWaiting: application.submittedAt
        ? Math.floor(
            (nowMs - new Date(application.submittedAt).getTime()) /
              (24 * 60 * 60 * 1000),
          )
        : null,
      // Filter above guarantees a non-null stage here.
      // Filter above guarantees a non-null stage here.
      stage: followUpStageOf(application.uiStatus) ?? "confirmed",
    }));

  const upcomingInterviews = store.applications
    .filter((application) => {
      // Only while the application is at the interview stage: the date
      // stays on it after an offer, a rejection or a withdrawal.
      if (
        application.uiStatus !== "Interview" ||
        !application.interviewScheduledAt
      ) {
        return false;
      }
      const scheduledMs = new Date(application.interviewScheduledAt).getTime();
      return (
        scheduledMs >= nowMs &&
        scheduledMs <= nowMs + DIGEST_INTERVIEW_WINDOW_MS
      );
    })
    .map((application) => ({
      applicationId: application.id,
      company: application.company,
      roleTitle: application.roleTitle,
      scheduledAt: application.interviewScheduledAt,
    }));

  const hasContent =
    newMatches.length > 0 ||
    followUpsDue.length > 0 ||
    upcomingInterviews.length > 0;

  return {
    newMatches,
    followUpsDue,
    upcomingInterviews,
    hasContent,
  };
};

/**
 * Reminders-strip read for the Applications workspace: follow-ups due +
 * upcoming interviews, without the job-match computation.
 */
export const listFollowUpsAndInterviews = (
  userId: string,
): Pick<UserDigest, "followUpsDue" | "upcomingInterviews"> => {
  // Store-only read: deliberately skips buildDigestForUser's full job-fit
  // evaluation — GET /reminders must stay cheap.
  const store = getUserStore(userId);
  const nowMs = Date.now();

  // An accepted offer can pause every other follow-up without deleting it.
  const remindersPaused = areRemindersPaused(store.applications);
  const followUpsDue = store.applications
    .filter(
      (application) =>
        !remindersPaused &&
        application.followUpDueAt !== null &&
        new Date(application.followUpDueAt).getTime() <= nowMs &&
        followUpStageOf(application.uiStatus) !== null,
    )
    .map((application) => ({
      applicationId: application.id,
      company: application.company,
      roleTitle: application.roleTitle,
      dueAt: application.followUpDueAt,
      daysWaiting: application.submittedAt
        ? Math.floor(
            (nowMs - new Date(application.submittedAt).getTime()) /
              (24 * 60 * 60 * 1000),
          )
        : null,
      // Filter above guarantees a non-null stage here.
      stage: followUpStageOf(application.uiStatus) ?? "confirmed",
    }));

  const upcomingInterviews = store.applications
    .filter((application) => {
      // Only while the application is at the interview stage: the date
      // stays on it after an offer, a rejection or a withdrawal.
      if (
        application.uiStatus !== "Interview" ||
        !application.interviewScheduledAt
      ) {
        return false;
      }
      const scheduledMs = new Date(application.interviewScheduledAt).getTime();
      return (
        scheduledMs >= nowMs &&
        scheduledMs <= nowMs + DIGEST_INTERVIEW_WINDOW_MS
      );
    })
    .map((application) => ({
      applicationId: application.id,
      company: application.company,
      roleTitle: application.roleTitle,
      scheduledAt: application.interviewScheduledAt,
    }));

  return { followUpsDue, upcomingInterviews };
};

// ---------------------------------------------------------------------------
// Quiet hours
// ---------------------------------------------------------------------------

const parseHm = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
};

/**
 * Quiet-hours window check on "HH:MM" clock strings (UTC). The window is
 * half-open `[start, end)`. Overnight spans (e.g. 22:00 -> 07:00) wrap past
 * midnight. `start === end` means an empty (disabled) window, and malformed
 * clock strings never silence notifications.
 */
export const isWithinQuietHours = (
  now: string,
  start: string,
  end: string,
): boolean => {
  const current = parseHm(now);
  const startMinutes = parseHm(start);
  const endMinutes = parseHm(end);
  if (current === null || startMinutes === null || endMinutes === null) {
    return false;
  }
  if (startMinutes === endMinutes) {
    return false;
  }
  if (startMinutes < endMinutes) {
    return current >= startMinutes && current < endMinutes;
  }
  // Overnight span: quiet hours wrap past midnight.
  return current >= startMinutes || current < endMinutes;
};

/**
 * "HH:MM" wall-clock time of `date` in `timeZone`, so quiet hours mean
 * the candidate's night, not UTC's. A missing or unknown zone uses UTC.
 */
export const formatHmInZone = (
  date: Date,
  timeZone: string | null | undefined,
): string => {
  const zone = timeZone && isValidTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hours = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minutes = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hours}:${minutes}`;
};

// ---------------------------------------------------------------------------
// Delivery channels
// ---------------------------------------------------------------------------

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

interface ExpoPushTicket {
  status?: string;
  message?: string;
}

/**
 * What happened to a push, per token. `unknown` means Expo may have
 * accepted it (the response was lost, unreadable or a gateway error), so a
 * caller must not send it again: sending twice is worse than missing one.
 */
export interface PushOutcome {
  delivered: number;
  rejected: number;
  unknown: number;
  total: number;
}

/** Network errors that mean the request never reached Expo. */
const NEVER_SENT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

const wasNeverSent = (error: unknown): boolean => {
  const cause = error instanceof Error ? error.cause : undefined;
  const code =
    typeof cause === "object" && cause !== null && "code" in cause
      ? cause.code
      : undefined;
  return typeof code === "string" && NEVER_SENT_ERROR_CODES.has(code);
};

/**
 * A server error (5xx) can come after Expo already took the batch, so its
 * outcome is unknown. A client error (4xx, rate limiting included) means
 * the request was refused before anything was sent.
 */
const isAmbiguousPushStatus = (status: number): boolean => status >= 500;

/**
 * Sends one Expo push notification per token via the Expo push API v2,
 * batching up to 100 tokens per HTTP request. Never throws: each token is
 * counted as delivered (an "ok" ticket), rejected (an error ticket, a
 * refused request, or a connection that never opened) or unknown.
 */
export const sendExpoPush = async (
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, unknown>,
): Promise<PushOutcome> => {
  const validTokens = [
    ...new Set(
      tokens.filter(
        (token) => typeof token === "string" && token.trim().length > 0,
      ),
    ),
  ];
  const outcome: PushOutcome = {
    delivered: 0,
    rejected: 0,
    unknown: 0,
    total: validTokens.length,
  };

  for (
    let index = 0;
    index < validTokens.length;
    index += EXPO_PUSH_BATCH_SIZE
  ) {
    const batch = validTokens.slice(index, index + EXPO_PUSH_BATCH_SIZE);
    const messages: ExpoPushMessage[] = batch.map((token) => ({
      to: token,
      title,
      body,
      data: { channelId: "default", ...data },
    }));

    let response: Response;
    try {
      response = await fetch(EXPO_PUSH_ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(messages),
      });
    } catch (error) {
      logger.error("Expo push dispatch failed", { error });
      if (wasNeverSent(error)) {
        outcome.rejected += batch.length;
      } else {
        outcome.unknown += batch.length;
      }
      continue;
    }

    if (!response.ok) {
      logger.error("Expo push API rejected the batch", {
        status: response.status,
        batchSize: batch.length,
      });
      if (isAmbiguousPushStatus(response.status)) {
        outcome.unknown += batch.length;
      } else {
        outcome.rejected += batch.length;
      }
      continue;
    }

    let tickets: ExpoPushTicket[] | null = null;
    try {
      const payload = (await response.json()) as { data?: ExpoPushTicket[] };
      tickets =
        Array.isArray(payload.data) && payload.data.length === batch.length
          ? payload.data
          : null;
    } catch (error) {
      logger.warn("Expo push response could not be read", { error });
    }
    if (!tickets) {
      // Accepted, but which tokens were taken is not known.
      outcome.unknown += batch.length;
      continue;
    }

    // Partial delivery counts: one dead token must not hold back the
    // devices that did receive the push.
    const ok = tickets.filter((ticket) => ticket.status === "ok").length;
    outcome.delivered += ok;
    outcome.rejected += tickets.length - ok;
    if (ok < tickets.length) {
      logger.warn("Expo push API returned non-ok tickets", {
        bad: tickets.filter((ticket) => ticket.status !== "ok"),
      });
    }
  }
  return outcome;
};

/**
 * What happened to a digest email. "not-sent": cancelled by the last check,
 * or failed before reaching the provider. "unknown": failed while being
 * handed to the provider, which may have taken it; an email sent twice is
 * worse than one missed, so it is not sent again.
 */
export type DigestEmailOutcome = "sent" | "not-sent" | "unknown";

/**
 * Sends the digest as an email through the shared email package
 * (`daily-digest` template). `beforeSend` runs after the email is built and
 * right before it goes to the provider. Never throws, and logs no address.
 */
export const sendDigestEmail = async (
  input: SendDigestEmailInput,
  beforeSend?: () => Promise<boolean>,
): Promise<DigestEmailOutcome> => {
  try {
    const { sendEmailChecked } = await import("@workspace/email/server");
    const result = await sendEmailChecked({
      to: input.email,
      template: "daily-digest",
      locale: input.locale ?? "en",
      variables: {
        newMatches: input.digest.newMatches,
        followUpsDue: input.digest.followUpsDue,
        upcomingInterviews: input.digest.upcomingInterviews,
        dashboardUrl: getDigestDashboardUrl(),
      },
      beforeSend,
    });
    return result.status === "sent" ? "sent" : "not-sent";
  } catch (error) {
    const { isSafeEmailError } = await import("@workspace/email/deliver");
    // Only the stage and code: provider errors can name the recipient.
    const stage = isSafeEmailError(error) ? error.stage : "send";
    logger.error("Daily digest email failed", {
      userId: input.userId,
      stage,
      code: isSafeEmailError(error) ? error.code : "EMAIL_SEND_FAILED",
    });
    return stage === "send" ? "unknown" : "not-sent";
  }
};

// ---------------------------------------------------------------------------
// Digest run (push channel, hourly schedule, one digest a day each)
// ---------------------------------------------------------------------------

/**
 * Server-to-server daily digest tick over the push channel. Email delivery
 * stays a separate exported function (`sendDigestEmail`) because the
 * in-memory career store has no user email address; the cron route can wire
 * it to the durable user table later.
 *
 * Production-correct: eligible users are enumerated from PostgreSQL
 * (`notification_state` x `push_device`) so a fresh serverless invocation
 * still sees every opted-in candidate — the in-process store map would be
 * empty on a cold lambda. Each store is hydrated before the digest is built
 * and `lastDigestSentAt` is persisted immediately after a successful send.
 * Without `DATABASE_URL` (in-memory dev/test), the process store map is the
 * enumeration source instead.
 *
 * Per user, in order:
 * 1. Skip unless `digestEnabled` AND `pushEnabled` with at least one device.
 * 2. Skip unless `dataProcessingConsent` (GDPR consent gate).
 * 3. Per phone: skip unless due (one digest a day) and outside its own
 *    quiet hours (settings zone, else the phone's, else UTC).
 * 4. Skip a phone whose digest (windowed on its last digest) is empty.
 * 5. Claim the phone, re-read settings, push; give the claim back only on
 *    a push known not to have been sent.
 */
interface DigestCandidate {
  userId: string;
  /** Every phone, also when the push channel is off (for their zone). */
  devices: DigestDevice[];
  pushEnabled: boolean;
  emailEnabled: boolean;
}

const toDigestDevice = (row: {
  expoToken: string;
  timeZone: string | null;
  locale: string | null;
  lastDigestSentAt: Date | null;
}): DigestDevice => ({
  token: row.expoToken,
  timeZone: row.timeZone && isValidTimeZone(row.timeZone) ? row.timeZone : null,
  locale:
    NOTIFICATION_LOCALE_LIST.find((locale) => locale === row.locale) ?? null,
  lastDigestSentAt: row.lastDigestSentAt?.toISOString() ?? null,
});

/** Materializes a user store without throwing on an unauthenticated id. */
const storeFor = (userId: string): UserCareerStore | undefined => {
  try {
    return getUserStore(userId);
  } catch {
    return undefined;
  }
};

const listDigestCandidatesFromDatabase = async (): Promise<
  DigestCandidate[]
> => {
  const { db } = await import("@workspace/db/server");
  const { notificationState, pushDevice } =
    await import("@workspace/db/schema");
  const { and, eq, or } = await import("@workspace/db");

  // One join for every opted-in candidate and their phones: no query per
  // candidate, and no parameter list that grows with the user count. A
  // left join keeps email-only candidates without a phone.
  const rows = await db
    .select({
      userId: notificationState.userId,
      pushEnabled: notificationState.pushEnabled,
      emailEnabled: notificationState.emailEnabled,
      expoToken: pushDevice.expoToken,
      timeZone: pushDevice.timeZone,
      locale: pushDevice.locale,
      lastDigestSentAt: pushDevice.lastDigestSentAt,
    })
    .from(notificationState)
    .leftJoin(pushDevice, eq(pushDevice.userId, notificationState.userId))
    .where(
      and(
        eq(notificationState.digestEnabled, true),
        or(
          eq(notificationState.pushEnabled, true),
          eq(notificationState.emailEnabled, true),
        ),
      ),
    );

  const candidates = new Map<string, DigestCandidate>();
  for (const row of rows) {
    const candidate = candidates.get(row.userId) ?? {
      userId: row.userId,
      devices: [],
      pushEnabled: row.pushEnabled,
      emailEnabled: row.emailEnabled,
    };
    if (row.expoToken !== null) {
      candidate.devices.push(
        toDigestDevice({
          expoToken: row.expoToken,
          timeZone: row.timeZone,
          locale: row.locale,
          lastDigestSentAt: row.lastDigestSentAt,
        }),
      );
    }
    candidates.set(row.userId, candidate);
  }
  // Push needs a phone; email does not.
  return [...candidates.values()].filter(
    (candidate) =>
      candidate.emailEnabled ||
      (candidate.pushEnabled && candidate.devices.length > 0),
  );
};

/**
 * The account's address for the digest email, read when it is sent: only a
 * verified address of a non-anonymous account, else null.
 */
/** @internal Exported for the integration test. */
export const loadDigestEmailAddress = async (
  userId: string,
): Promise<string | null> => {
  const { db } = await import("@workspace/db/server");
  const { user } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const [row] = await db
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      isAnonymous: user.isAnonymous,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row?.emailVerified && !row.isAnonymous ? row.email : null;
};

/**
 * The account's digest email, once a day, outside quiet hours in the zone
 * chosen in settings (else a phone's reported zone, else UTC), windowed on
 * the last email digest. Claims the account first (claimDigestSend), then
 * re-reads the settings and the address before sending. A send whose
 * outcome is unknown keeps the claim, so the same email is never sent twice.
 */
const sendDurableEmailDigest = async (
  candidate: DigestCandidate,
  settings: CurrentDigestSettings,
  lastSentAt: string | null,
  now: Date,
): Promise<DeviceDigestOutcome> => {
  if (!candidate.emailEnabled || !isDigestDue(lastSentAt, now.getTime())) {
    return "skipped";
  }
  const fallbackZone =
    candidate.devices.find((device) => device.timeZone)?.timeZone ?? null;
  const isQuiet = (current: DigestSettings) =>
    isWithinQuietHours(
      formatHmInZone(now, current.timeZone ?? fallbackZone),
      current.quietHoursStart,
      current.quietHoursEnd,
    );
  if (isQuiet(settings)) {
    return "skipped";
  }

  const digest = buildDigestForUser(candidate.userId, lastSentAt);
  if (!digest.hasContent) {
    return "skipped";
  }

  const claimedAt = now.toISOString();
  if (!(await claimDigestSend(candidate.userId, lastSentAt, claimedAt))) {
    return "skipped";
  }

  // Last check before an irreversible send: opt-ins, consent, quiet hours,
  // language and the address as they are now.
  const ready = await releasingClaimOnFailure(
    candidate.userId,
    lastSentAt,
    claimedAt,
    async () => {
      const current = await loadCurrentDigestSettings(
        candidate.userId,
        settings,
      );
      if (!current?.emailEnabled || isQuiet(current)) {
        return null;
      }
      const email = await loadDigestEmailAddress(candidate.userId);
      return email ? { email, current } : null;
    },
  );
  if (!ready) {
    return (await giveBackUnsentClaim(candidate.userId, () =>
      releaseDigestClaim(candidate.userId, lastSentAt, claimedAt),
    ))
      ? "skipped"
      : "failed";
  }

  const locale =
    ready.current.locale ??
    candidate.devices.find((device) => device.locale)?.locale ??
    "en";
  // Checked again once the email is built, right before it goes to the
  // provider: an opt-out, withdrawn consent, quiet hours or a new address
  // saved meanwhile cancels it. Only a change made while the provider is
  // being called can race the send, and that cannot be recalled.
  const stillAllowed = async (): Promise<boolean> => {
    const current = await loadCurrentDigestSettings(candidate.userId, settings);
    if (!current?.emailEnabled || isQuiet(current)) {
      return false;
    }
    return (await loadDigestEmailAddress(candidate.userId)) === ready.email;
  };
  const outcome = await sendDigestEmail(
    { userId: candidate.userId, email: ready.email, locale, digest },
    stillAllowed,
  );
  if (outcome === "sent") {
    return "delivered";
  }
  if (outcome === "not-sent") {
    return (await giveBackUnsentClaim(candidate.userId, () =>
      releaseDigestClaim(candidate.userId, lastSentAt, claimedAt),
    ))
      ? "skipped"
      : "failed";
  }
  logger.warn("Digest email outcome unknown; its claim is kept", {
    userId: candidate.userId,
  });
  return "failed";
};

/**
 * Account-level claim on `notification_state.last_digest_sent_at`, used by
 * the email digest. The push digest claims per phone (claimDeviceDigest).
 *
 * Claims one candidate's digest across every instance before anything is
 * sent: a compare-and-set of `last_digest_sent_at` from the value this run
 * hydrated (and windowed the digest on) to `claimedAt`. Exactly one of two
 * concurrent workers matches; the other finds the value already moved and
 * skips the candidate. The claim also requires the digest and email
 * opt-ins as they are now, so an opt-out made after the candidate list was read
 * wins. Millisecond truncation matches the JavaScript Date round trip of the
 * hydrated value.
 */
/** @internal Exported for the concurrency integration test. */
export const claimDigestSend = async (
  userId: string,
  previous: string | null,
  claimedAt: string,
): Promise<boolean> => {
  if (!process.env.DATABASE_URL) {
    return true;
  }
  const { db } = await import("@workspace/db/server");
  const { notificationState } = await import("@workspace/db/schema");
  const { and, eq, isNull, sql } = await import("@workspace/db");
  const rows = await db
    .update(notificationState)
    .set({ lastDigestSentAt: new Date(claimedAt), updatedAt: new Date() })
    .where(
      and(
        eq(notificationState.userId, userId),
        eq(notificationState.digestEnabled, true),
        eq(notificationState.emailEnabled, true),
        previous === null
          ? isNull(notificationState.lastDigestSentAt)
          : sql`date_trunc('milliseconds', ${notificationState.lastDigestSentAt}) = ${previous}::timestamp`,
      ),
    )
    .returning({ userId: notificationState.userId });
  return rows.length > 0;
};

/**
 * Runs `step` after a successful digest claim. If it throws, the claim is
 * given back before the error propagates, so the next run's window still
 * starts at the last digest actually sent.
 */
/** @internal Exported for the concurrency integration test. */
export const releasingClaimOnFailure = async <T>(
  userId: string,
  previous: string | null,
  claimedAt: string,
  step: () => Promise<T>,
): Promise<T> => {
  try {
    return await step();
  } catch (error) {
    await giveBackUnsentClaim(userId, () =>
      releaseDigestClaim(userId, previous, claimedAt),
    );
    throw error;
  }
};

const RELEASE_ATTEMPTS = 3;
const RELEASE_BACKOFF_MS = 100;

/**
 * Gives back the claim of a digest known not to have reached the provider,
 * retrying a failed release with backoff. A claim left in place would make
 * the run treat that digest as sent for a day, so a release that still
 * fails is logged as an error and reported (false), never as a skip.
 */
/** @internal Exported for tests. */
export const giveBackUnsentClaim = async (
  userId: string,
  release: () => Promise<boolean>,
  backoffMs = RELEASE_BACKOFF_MS,
): Promise<boolean> => {
  for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt += 1) {
    if (await release()) {
      return true;
    }
    if (attempt < RELEASE_ATTEMPTS - 1) {
      await new Promise((resolve) => {
        setTimeout(resolve, backoffMs * 2 ** attempt);
      });
    }
  }
  logger.error(
    "Could not give back an unsent digest claim; this digest is missed",
    { userId },
  );
  return false;
};

/**
 * Whether the candidate still wants this digest right now: both opt-ins on
 * and data-processing consent granted, read straight from PostgreSQL
 * (bypassing the request cache).
 */
/**
 * The candidate's digest settings and channel opt-ins as they are now, or
 * null when the digest is no longer wanted (turned off, or processing
 * consent withdrawn). Read
 * after the claim, so quiet hours, zone and language saved while the run
 * was working are the ones the send uses. Without a database the run's own
 * settings stand.
 */
export const loadCurrentDigestSettings = async (
  userId: string,
  fallback: CurrentDigestSettings,
): Promise<CurrentDigestSettings | null> => {
  if (!process.env.DATABASE_URL) {
    return fallback;
  }
  const { db } = await import("@workspace/db/server");
  const { notificationState } = await import("@workspace/db/schema");
  const { eq } = await import("@workspace/db");
  const [state] = await db
    .select({
      digestEnabled: notificationState.digestEnabled,
      pushEnabled: notificationState.pushEnabled,
      emailEnabled: notificationState.emailEnabled,
      quietHoursStart: notificationState.quietHoursStart,
      quietHoursEnd: notificationState.quietHoursEnd,
      timeZone: notificationState.timeZone,
      locale: notificationState.locale,
    })
    .from(notificationState)
    .where(eq(notificationState.userId, userId))
    .limit(1);
  if (!state?.digestEnabled) {
    return null;
  }
  if (!(await readCandidateConsentNow(userId)).dataProcessingConsent) {
    return null;
  }
  return {
    pushEnabled: state.pushEnabled,
    emailEnabled: state.emailEnabled,
    quietHoursStart: state.quietHoursStart,
    quietHoursEnd: state.quietHoursEnd,
    timeZone:
      state.timeZone && isValidTimeZone(state.timeZone) ? state.timeZone : null,
    locale:
      NOTIFICATION_LOCALE_LIST.find((locale) => locale === state.locale) ??
      null,
  };
};

/** Whether the push digest is still wanted. */
/** @internal Exported for the concurrency integration test. */
export const isDigestStillWanted = async (userId: string): Promise<boolean> =>
  (
    await loadCurrentDigestSettings(userId, {
      pushEnabled: true,
      emailEnabled: false,
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
      timeZone: null,
      locale: null,
    })
  )?.pushEnabled === true;

/**
 * Claims one phone's digest across every instance before it is sent: a
 * compare-and-set of that phone's `last_digest_sent_at` from the value the
 * run read (and windowed the digest on) to `claimedAt`. Of two concurrent
 * runs exactly one matches. Returns the phone as it is now (zone and
 * language reported meanwhile included), or null when the claim lost or
 * the phone was removed.
 */
/** @internal Exported for the concurrency integration test. */
export const claimDeviceDigest = async (
  userId: string,
  token: string,
  previous: string | null,
  claimedAt: string,
): Promise<DigestDevice | null> => {
  const { db } = await import("@workspace/db/server");
  const { pushDevice } = await import("@workspace/db/schema");
  const { and, eq, isNull, sql } = await import("@workspace/db");
  const [row] = await db
    .update(pushDevice)
    .set({ lastDigestSentAt: new Date(claimedAt) })
    .where(
      and(
        eq(pushDevice.userId, userId),
        eq(pushDevice.expoToken, token),
        previous === null
          ? isNull(pushDevice.lastDigestSentAt)
          : sql`date_trunc('milliseconds', ${pushDevice.lastDigestSentAt}) = ${previous}::timestamp`,
      ),
    )
    .returning({
      expoToken: pushDevice.expoToken,
      timeZone: pushDevice.timeZone,
      locale: pushDevice.locale,
      lastDigestSentAt: pushDevice.lastDigestSentAt,
    });
  return row ? toDigestDevice(row) : null;
};

/**
 * Gives a phone's claim back when its digest was not sent (or was refused),
 * so the next run tries again. Compare-and-set: a newer claim is kept.
 */
/** @internal Exported for the concurrency integration test. */
export const releaseDeviceDigestClaim = async (
  userId: string,
  token: string,
  previous: string | null,
  claimedAt: string,
): Promise<boolean> => {
  try {
    const { db } = await import("@workspace/db/server");
    const { pushDevice } = await import("@workspace/db/schema");
    const { and, eq, sql } = await import("@workspace/db");
    const ours = and(
      eq(pushDevice.userId, userId),
      eq(pushDevice.expoToken, token),
      sql`date_trunc('milliseconds', ${pushDevice.lastDigestSentAt}) = ${claimedAt}::timestamp`,
    );
    const released = await db
      .update(pushDevice)
      .set({ lastDigestSentAt: previous === null ? null : new Date(previous) })
      .where(ours)
      .returning({ id: pushDevice.id });
    if (released.length > 0) {
      return true;
    }
    // Nothing matched: done only if no claim of ours is left (the phone
    // was removed, or a later run holds it). If ours is still there, the
    // release did not take: report it so it is retried.
    const [left] = await db
      .select({ id: pushDevice.id })
      .from(pushDevice)
      .where(ours)
      .limit(1);
    return left === undefined;
  } catch (error) {
    logger.error("Failed to release an unsent device digest claim", {
      userId,
      error,
    });
    return false;
  }
};

type DeviceDigestOutcome = "delivered" | "failed" | "skipped";

/**
 * One phone's digest on the durable path: window from that phone's last
 * digest, claim, re-read the settings (quiet hours, zone, language,
 * opt-ins, consent) and the phone itself, then send. A refused push gives
 * the claim back; a push with an unknown outcome keeps it, so the same
 * digest is never sent twice.
 */
const sendDurableDeviceDigest = async (
  userId: string,
  device: DigestDevice,
  settings: CurrentDigestSettings,
  now: Date,
): Promise<DeviceDigestOutcome> => {
  const digest = buildDigestForUser(userId, device.lastDigestSentAt);
  if (!digest.hasContent) {
    return "skipped";
  }

  const previous = device.lastDigestSentAt;
  const claimedAt = now.toISOString();
  const claimed = await claimDeviceDigest(
    userId,
    device.token,
    previous,
    claimedAt,
  );
  if (!claimed) {
    return "skipped";
  }
  const release = () =>
    giveBackUnsentClaim(userId, () =>
      releaseDeviceDigestClaim(userId, device.token, previous, claimedAt),
    );

  // Last check before an irreversible send. A change after this point
  // races the push provider itself and cannot be recalled.
  let current: CurrentDigestSettings | null;
  try {
    current = await loadCurrentDigestSettings(userId, settings);
  } catch (error) {
    await release();
    throw error;
  }
  if (
    !current?.pushEnabled ||
    devicesOutsideQuietHours([claimed], current, now).length === 0
  ) {
    return (await release()) ? "skipped" : "failed";
  }

  const push = await sendDevicePush(claimed, current.locale, digest);
  if (push.delivered > 0) {
    return "delivered";
  }
  if (push.unknown > 0) {
    logger.warn("Digest push outcome unknown; its claim is kept", { userId });
    return "failed";
  }
  await release();
  return "failed";
};

/**
 * Gives a claim back when nothing was delivered, so the next run can try
 * again. Compare-and-set as well: a newer claim by another run is kept.
 */
/** @internal Exported for the concurrency integration test. */
export const releaseDigestClaim = async (
  userId: string,
  previous: string | null,
  claimedAt: string,
): Promise<boolean> => {
  if (!process.env.DATABASE_URL) {
    return true;
  }
  try {
    const { db } = await import("@workspace/db/server");
    const { notificationState } = await import("@workspace/db/schema");
    const { and, eq, sql } = await import("@workspace/db");
    const ours = and(
      eq(notificationState.userId, userId),
      sql`date_trunc('milliseconds', ${notificationState.lastDigestSentAt}) = ${claimedAt}::timestamp`,
    );
    const released = await db
      .update(notificationState)
      .set({
        lastDigestSentAt: previous === null ? null : new Date(previous),
        updatedAt: new Date(),
      })
      .where(ours)
      .returning({ userId: notificationState.userId });
    if (released.length > 0) {
      return true;
    }
    // Nothing matched: done only if no claim of ours is left (the account
    // was deleted, or a later run holds it). If ours is still there, the
    // release did not take: report it so it is retried.
    const [left] = await db
      .select({ userId: notificationState.userId })
      .from(notificationState)
      .where(ours)
      .limit(1);
    return left === undefined;
  } catch (error) {
    logger.error("Failed to release an undelivered digest claim", {
      userId,
      error,
    });
    return false;
  }
};

// Single-process overlap guard: a second invocation in the same process
// returns early. Across instances, `claimDigestSend` makes each candidate's
// digest send at most once.
let digestRunInFlight = false;

/**
 * Digest for one durably enumerated candidate. Runs inside that candidate's
 * workspace scope and records its outcome on `result`.
 */
const sendDurableCandidateDigest = async (
  candidate: DigestCandidate,
  result: DailyDigestRunResult,
): Promise<void> => {
  const store = storeFor(candidate.userId);

  const consent = await getCandidateConsent(candidate.userId);
  if (!consent.dataProcessingConsent) {
    result.skipped += 1;
    return;
  }

  const now = new Date();
  const notification = store?.notificationState;
  const settings: CurrentDigestSettings = {
    pushEnabled: candidate.pushEnabled,
    emailEnabled: candidate.emailEnabled,
    timeZone: notification?.timeZone ?? null,
    locale: notification?.locale ?? null,
    quietHoursStart: notification?.quietHoursStart ?? "22:00",
    quietHoursEnd: notification?.quietHoursEnd ?? "07:00",
  };
  // Each phone on its own: due once a day, outside its own quiet hours.
  const due = candidate.pushEnabled
    ? devicesOutsideQuietHours(
        candidate.devices.filter((device) =>
          isDigestDue(device.lastDigestSentAt, now.getTime()),
        ),
        settings,
        now,
      )
    : [];

  const outcomes: DeviceDigestOutcome[] = [];
  for (const device of due) {
    outcomes.push(
      await sendDurableDeviceDigest(candidate.userId, device, settings, now),
    );
  }
  const emailOutcome = await sendDurableEmailDigest(
    candidate,
    settings,
    notification?.lastDigestSentAt ?? null,
    now,
  );
  outcomes.push(emailOutcome);
  if (emailOutcome !== "skipped" && store) {
    store.notificationState.lastDigestSentAt = now.toISOString();
  }

  const delivered = outcomes.filter(
    (outcome) => outcome === "delivered",
  ).length;
  const failed = outcomes.filter((outcome) => outcome === "failed").length;
  if (delivered > 0) {
    result.sent += 1;
  } else if (failed > 0) {
    result.errors += 1;
  } else {
    result.skipped += 1;
  }
};

const runDailyDigestInner = async (
  result: DailyDigestRunResult,
): Promise<DailyDigestRunResult> => {
  // Enumeration: durable rows when available, process stores otherwise.
  let candidates: DigestCandidate[] = [];
  let durableEnumeration = false;
  if (process.env.DATABASE_URL) {
    try {
      candidates = await listDigestCandidatesFromDatabase();
      durableEnumeration = true;
    } catch (error) {
      logger.error("Digest candidate enumeration from PostgreSQL failed", {
        error,
      });
    }
  }

  if (durableEnumeration) {
    const { runWithWorkspace } = await import("./workspace-context");
    for (const candidate of candidates) {
      try {
        // Never load the workspace of someone who has not allowed
        // processing (#326); the digest is built from it.
        if (
          !(await getCandidateConsent(candidate.userId)).dataProcessingConsent
        ) {
          result.skipped += 1;
          continue;
        }
        // Each candidate is evaluated in a workspace hydrated from
        // PostgreSQL for this run, so a cold serverless invocation sees the
        // same jobs and applications as the instance that wrote them.
        await runWithWorkspace(candidate.userId, () =>
          sendDurableCandidateDigest(candidate, result),
        );
      } catch (error) {
        // One unloadable workspace must not stop the rest of the run.
        logger.error("Digest candidate workspace could not be loaded", {
          userId: candidate.userId,
          error,
        });
        result.errors += 1;
      }
    }

    return result;
  }

  const stores: UserCareerStore[] = listAllUserStores();
  for (const store of stores) {
    const { notificationState, pushDevices } = store;

    if (!notificationState.digestEnabled || !notificationState.pushEnabled) {
      result.skipped += 1;
      continue;
    }
    if (pushDevices.length === 0) {
      result.skipped += 1;
      continue;
    }

    const consent = await getCandidateConsent(store.userId);
    if (!consent.dataProcessingConsent) {
      result.skipped += 1;
      continue;
    }

    const now = new Date();
    const due = devicesOutsideQuietHours(
      pushDevices
        .filter((device) => isDigestDue(device.lastDigestSentAt, now.getTime()))
        .map((device) => ({
          token: device.expoToken,
          timeZone: device.timeZone,
          locale: device.locale,
          lastDigestSentAt: device.lastDigestSentAt,
        })),
      notificationState,
      now,
    );
    if (due.length === 0) {
      result.skipped += 1;
      continue;
    }

    let delivered = 0;
    let failed = 0;
    for (const device of due) {
      const digest = buildDigestForUser(store.userId, device.lastDigestSentAt);
      if (!digest.hasContent) {
        continue;
      }
      const push = await sendDevicePush(
        device,
        notificationState.locale,
        digest,
      );
      // Delivered, or maybe delivered: not sent again (see PushOutcome).
      if (push.delivered > 0 || push.unknown > 0) {
        const item = pushDevices.find(
          (candidate) => candidate.expoToken === device.token,
        );
        if (item) {
          item.lastDigestSentAt = now.toISOString();
        }
      }
      if (push.delivered > 0) {
        delivered += 1;
      } else {
        failed += 1;
      }
    }

    if (delivered > 0) {
      result.sent += 1;
    } else if (failed > 0) {
      result.errors += 1;
    } else {
      result.skipped += 1;
    }
  }

  return result;
};

export const runDailyDigest = async (): Promise<DailyDigestRunResult> => {
  const result: DailyDigestRunResult = { sent: 0, skipped: 0, errors: 0 };
  if (digestRunInFlight) {
    logger.warn("Daily digest run skipped: another run is in flight");
    return { ...result, overlapped: true };
  }
  digestRunInFlight = true;
  try {
    return await runDailyDigestInner(result);
  } finally {
    digestRunInFlight = false;
  }
};
