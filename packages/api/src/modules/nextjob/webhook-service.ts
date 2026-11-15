import { createHmac, timingSafeEqual } from "node:crypto";

import { atsWebhookPayloadSchema } from "../../schema/nextjob";
import { transitionApplicationStatus } from "./applications-service";
import {
  assertResourceOwnership,
  computeSha256,
  createId,
  listAllUserStores,
  normalizeToken,
} from "./store";

import type { ApplicationItem } from "./store";

export type AtsProvider = "greenhouse" | "lever";

export interface VerifyLeverOptions {
  signatureHeader?: string | null;
  parsedBody?: Record<string, unknown> | null;
  secret: string;
}

export interface AtsWebhookVerificationOptions {
  provider: AtsProvider;
  rawBody: string | Buffer;
  signatureHeader?: string | null;
  secret: string;
  parsedBody?: Record<string, unknown> | null;
}

export interface AtsWebhookVerificationResult {
  valid: boolean;
  provider: AtsProvider;
  error?: string;
}

export interface AtsWebhookProcessResult {
  success: boolean;
  provider: AtsProvider;
  eventType: string;
  handled: boolean;
  details?: Record<string, unknown>;
}

export interface CreatedAtsSignature {
  signature: string;
  headerValue: string;
  triggeredAt?: number;
}

/**
 * Constant-time comparison between two strings to prevent timing attacks.
 */
export const timingSafeCompare = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
};

/**
 * Strips common hashing algorithm prefixes (e.g. `sha256 `, `sha256=`) and trims whitespace.
 */
export const normalizeSignature = (rawSignature: string): string => {
  let sig = rawSignature.trim();
  const lower = sig.toLowerCase();
  if (lower.startsWith("sha256 ")) {
    sig = sig.slice(7).trim();
  } else if (lower.startsWith("sha256=")) {
    sig = sig.slice(7).trim();
  }
  return sig.toLowerCase();
};

/**
 * Computes HMAC-SHA256 digest of payload using the secret.
 */
export const computeHmacSha256 = (
  payload: string | Buffer,
  secret: string,
  encoding: "hex" | "base64" = "hex",
): string => {
  return createHmac("sha256", secret).update(payload).digest(encoding);
};

/**
 * Generic HMAC-SHA256 signature verification supporting hex and base64 digests with timing-safe comparison.
 */
export const verifyHmacSha256 = (
  payload: string | Buffer,
  signature: string,
  secret: string,
): boolean => {
  if (!signature || !secret) {
    return false;
  }

  const normalized = normalizeSignature(signature);
  const expectedHex = computeHmacSha256(payload, secret, "hex");

  if (timingSafeCompare(expectedHex, normalized)) {
    return true;
  }

  // Also support base64 digest verification if provider sent base64
  const expectedBase64 = computeHmacSha256(payload, secret, "base64");
  return timingSafeCompare(expectedBase64, signature.trim());
};

/**
 * Verifies Greenhouse Harvest / Webhook inbound payload signature.
 * Greenhouse sends the HMAC-SHA256 signature in the `Signature` (or `X-Greenhouse-Signature`) header,
 * formatted as `sha256 <hex_digest>` or `<hex_digest>`.
 */
export const verifyGreenhouseSignature = (
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string,
): boolean => {
  if (!signatureHeader || !secret) {
    return false;
  }
  return verifyHmacSha256(rawBody, signatureHeader, secret);
};

/**
 * Replay window for webhook timestamps. A signature over
 * `${secret}${triggeredAt}` stays valid forever, and the header/raw-body
 * HMAC scheme signs the whole body with no timestamp of its own — so every
 * Lever payload that carries `triggeredAt` is freshness-checked on all
 * acceptance paths. Greenhouse bodies (verified via header HMAC only) carry
 * no checked timestamp and cannot be freshness-enforced at the signature
 * level.
 */
export const MAX_WEBHOOK_AGE_SECONDS = 15 * 60;

/**
 * Normalizes a webhook timestamp to epoch seconds. Lever sends epoch
 * milliseconds (`triggeredAt: 1710000000000`); other producers use seconds.
 */
const toEpochSeconds = (timestamp: number): number =>
  timestamp > 1e12 ? Math.floor(timestamp / 1000) : timestamp;

/**
 * True when the timestamp is within `MAX_WEBHOOK_AGE_SECONDS` of now (both
 * directions, so far-future timestamps are rejected too).
 */
const isWebhookTimestampFresh = (timestampSeconds: number): boolean => {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return Math.abs(nowSeconds - timestampSeconds) <= MAX_WEBHOOK_AGE_SECONDS;
};

// In-process event-idempotency bookkeeping: dedupKey -> first-seen epoch ms.
// Bounded by TTL and entry cap; swap for a shared store when horizontally
// scaling (same trade-off as the per-user rate limiter).
const WEBHOOK_DEDUP_TTL_MS = MAX_WEBHOOK_AGE_SECONDS * 1000;
const WEBHOOK_DEDUP_MAX_ENTRIES = 1000;
const webhookDedupWindow = new Map<string, number>();

const pruneWebhookDedup = (now: number): void => {
  for (const [key, seenAt] of webhookDedupWindow) {
    if (now - seenAt > WEBHOOK_DEDUP_TTL_MS) {
      webhookDedupWindow.delete(key);
    }
  }
  while (webhookDedupWindow.size >= WEBHOOK_DEDUP_MAX_ENTRIES) {
    const oldestKey = webhookDedupWindow.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    webhookDedupWindow.delete(oldestKey);
  }
};

const isDuplicateWebhookEvent = (dedupKey: string): boolean => {
  const now = Date.now();
  pruneWebhookDedup(now);
  const seenAt = webhookDedupWindow.get(dedupKey);
  return seenAt !== undefined && now - seenAt <= WEBHOOK_DEDUP_TTL_MS;
};

const markWebhookEventSeen = (dedupKey: string): void => {
  webhookDedupWindow.set(dedupKey, Date.now());
};

/**
 * Clears the webhook idempotency window (test isolation only).
 */
export const resetWebhookDedupForTesting = (): void => {
  webhookDedupWindow.clear();
};

/**
 * Verifies Lever webhook payload signature.
 * Lever embeds `signature` and `triggeredAt` directly inside the JSON body,
 * signing `${secret}${triggeredAt}` with the secret token.
 * Alternatively, if sent via HTTP headers (`X-Lever-Signature` or `Signature`),
 * the raw payload is verified.
 */
export const verifyLeverSignature = (
  rawBody: string | Buffer,
  options: VerifyLeverOptions,
): boolean => {
  const { secret, signatureHeader, parsedBody } = options;
  if (!secret) {
    return false;
  }

  // 0. Replay window, enforced on EVERY acceptance path: any payload that
  // carries `triggeredAt` must be fresh. The header/raw-body fallback below
  // signs the whole body with no timestamp of its own, so without this
  // pre-check a captured header-signed delivery could be replayed forever
  // (the body's stale `triggeredAt` would not block it).
  if (parsedBody && parsedBody.triggeredAt !== undefined) {
    const triggeredAt = Number(parsedBody.triggeredAt);
    if (
      !Number.isFinite(triggeredAt) ||
      !isWebhookTimestampFresh(toEpochSeconds(triggeredAt))
    ) {
      return false;
    }
  }

  // 1. Lever native body-embedded specification:
  // Data to sign is `${signatureToken}${triggeredAt}`
  if (
    parsedBody &&
    typeof parsedBody.signature === "string" &&
    (typeof parsedBody.triggeredAt === "number" ||
      typeof parsedBody.triggeredAt === "string")
  ) {
    const triggeredAtStr = String(parsedBody.triggeredAt);
    const dataToSign = `${secret}${triggeredAtStr}`;
    const expectedHex = computeHmacSha256(dataToSign, secret, "hex");
    if (
      timingSafeCompare(expectedHex, normalizeSignature(parsedBody.signature))
    ) {
      return true;
    }
  }

  // 2. Standard header / raw body verification fallback:
  const candidateHeader =
    signatureHeader ||
    (typeof parsedBody?.signature === "string" ? parsedBody.signature : null);

  if (candidateHeader) {
    if (verifyHmacSha256(rawBody, candidateHeader, secret)) {
      return true;
    }
  }

  return false;
};

/**
 * Unified verification for inbound ATS webhook requests.
 */
export const verifyAtsWebhookSignature = (
  options: AtsWebhookVerificationOptions,
): AtsWebhookVerificationResult => {
  const { provider, rawBody, signatureHeader, secret, parsedBody } = options;

  if (!secret) {
    return {
      valid: false,
      provider,
      error: `Missing webhook secret for ${provider}`,
    };
  }

  if (provider === "greenhouse") {
    const isValid = verifyGreenhouseSignature(rawBody, signatureHeader, secret);
    return {
      valid: isValid,
      provider,
      error: isValid ? undefined : "Invalid Greenhouse signature",
    };
  }

  if (provider === "lever") {
    const isValid = verifyLeverSignature(rawBody, {
      signatureHeader,
      parsedBody,
      secret,
    });
    return {
      valid: isValid,
      provider,
      error: isValid ? undefined : "Invalid Lever signature",
    };
  }

  return {
    valid: false,
    provider,
    error: "Unsupported ATS provider",
  };
};

/**
 * Generates valid HMAC-SHA256 signatures for testing and payload signing.
 */
export const createAtsWebhookSignature = (
  provider: AtsProvider,
  payload: string | Record<string, unknown>,
  secret: string,
  options?: { triggeredAt?: number },
): CreatedAtsSignature => {
  if (provider === "greenhouse") {
    const rawBody =
      typeof payload === "string" ? payload : JSON.stringify(payload);
    const digestHex = computeHmacSha256(rawBody, secret, "hex");
    return {
      signature: digestHex,
      headerValue: `sha256 ${digestHex}`,
    };
  }

  // Lever: embed or sign with triggeredAt
  const triggeredAt =
    options?.triggeredAt ??
    (typeof payload === "object" && payload && "triggeredAt" in payload
      ? Number(payload.triggeredAt)
      : Date.now());

  const dataToSign = `${secret}${triggeredAt}`;
  const digestHex = computeHmacSha256(dataToSign, secret, "hex");

  return {
    signature: digestHex,
    headerValue: digestHex,
    triggeredAt,
  };
};

const WEBHOOK_EVENT_ACTOR = "ats_webhook";

const COMPANY_HINT_KEYS = new Set([
  "company",
  "company_name",
  "companyname",
  "employer",
  "organization",
  "org",
]);

const TITLE_HINT_KEYS = new Set([
  "title",
  "job_title",
  "jobtitle",
  "job_name",
  "position",
  "role",
  "role_title",
]);

const collectWebhookHintValues = (
  payload: Record<string, unknown>,
): { companies: string[]; titles: string[] } => {
  const companies: string[] = [];
  const titles: string[] = [];

  const visit = (value: unknown, depth: number): void => {
    if (
      depth > 3 ||
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return;
    }
    for (const [key, nested] of Object.entries(
      value as Record<string, unknown>,
    )) {
      const normalizedKey = key.toLowerCase();
      if (typeof nested === "string" && nested.trim().length > 0) {
        if (COMPANY_HINT_KEYS.has(normalizedKey)) companies.push(nested);
        if (TITLE_HINT_KEYS.has(normalizedKey)) titles.push(nested);
      } else {
        visit(nested, depth + 1);
      }
    }
  };

  visit(payload, 0);
  return { companies, titles };
};

const hintMatchesApplicationField = (field: string, hint: string): boolean => {
  const normalizedField = normalizeToken(field);
  const normalizedHint = normalizeToken(hint);
  if (normalizedField.length === 0 || normalizedHint.length === 0) {
    return false;
  }
  return (
    normalizedField === normalizedHint ||
    normalizedField.includes(normalizedHint) ||
    normalizedHint.includes(normalizedField)
  );
};

interface ResolvedWebhookApplication {
  userId: string;
  application: ApplicationItem;
}

/**
 * Resolves the application targeted by an inbound webhook without an
 * authenticated session: an explicit `applicationId` is matched directly,
 * otherwise a conservative company AND title hint match is used. Ambiguous,
 * hint-incomplete, or unmatched payloads resolve to `null` and are
 * acknowledged without mutation.
 */
const resolveApplicationForWebhookEvent = (
  payload: Record<string, unknown>,
  explicitApplicationId?: string,
): ResolvedWebhookApplication | null => {
  if (explicitApplicationId) {
    for (const store of listAllUserStores()) {
      const application = store.applications.find(
        (candidate) => candidate.id === explicitApplicationId,
      );
      if (application) {
        assertResourceOwnership(
          application.userId,
          store.userId,
          "application",
        );
        return { userId: store.userId, application };
      }
    }
    return null;
  }

  const hints = collectWebhookHintValues(payload);
  // Hint matching requires BOTH a company and a title hint: a title-only or
  // company-only payload is too weak to attribute an application conservatively.
  if (hints.companies.length === 0 || hints.titles.length === 0) {
    return null;
  }

  const matches: ResolvedWebhookApplication[] = [];
  for (const store of listAllUserStores()) {
    for (const application of store.applications) {
      const companyMatches = hints.companies.some((hint) =>
        hintMatchesApplicationField(application.company, hint),
      );
      const titleMatches = hints.titles.some((hint) =>
        hintMatchesApplicationField(application.roleTitle, hint),
      );
      if (companyMatches && titleMatches) {
        matches.push({ userId: store.userId, application });
      }
    }
  }

  // Conservative: only act when exactly one application matches the hints.
  return matches.length === 1 ? matches[0]! : null;
};

const appendWebhookOnlyEvent = (
  application: ApplicationItem,
  toState: string,
  reason: string,
): void => {
  application.events.unshift({
    id: createId("evt"),
    applicationId: application.id,
    fromState: application.internalState,
    toState,
    actor: WEBHOOK_EVENT_ACTOR,
    reason,
    createdAt: new Date().toISOString(),
  });
};

/**
 * Processes validated ATS webhook events: extracts normalized metadata and,
 * when the target application can be resolved unambiguously, maps the event to
 * application state.
 *
 * Mapping contract:
 * - interview-type events   -> UI status "Interview"
 * - rejection-type events   -> UI status "Rejected"
 * - assessment-type events  -> internal ASSESSMENT event only (no status change)
 * - anything else           -> application event only, no status change
 *
 * Inbound webhooks NEVER mark an application as Confirmed; submission
 * verification stays exclusively with `recordApplicationSubmission`.
 */
export const processAtsWebhookEvent = (
  provider: AtsProvider,
  payload: Record<string, unknown> | null,
  applicationId?: string,
): AtsWebhookProcessResult => {
  if (!payload) {
    return {
      success: true,
      provider,
      eventType: "unknown",
      handled: false,
    };
  }

  if (provider !== "greenhouse" && provider !== "lever") {
    return {
      success: false,
      provider,
      eventType: "unsupported",
      handled: false,
    };
  }

  const parsedPayload = atsWebhookPayloadSchema.safeParse(payload);
  const explicitApplicationId =
    applicationId ??
    (parsedPayload.success ? parsedPayload.data.applicationId : undefined);

  const eventType =
    provider === "greenhouse"
      ? typeof payload.action === "string"
        ? payload.action
        : "unknown"
      : typeof payload.event === "string"
        ? payload.event
        : "unknown";

  // Idempotency: providers retry deliveries, and an in-window replay of a
  // correctly signed event must not re-fire transitions or duplicate events.
  // Keyed on the stable event identity (provider + type + application +
  // payload) with a bounded TTL matching the signature replay window.
  const dedupKey = computeSha256(
    JSON.stringify({
      provider,
      eventType,
      applicationId: explicitApplicationId,
      payload,
    }),
  );
  if (isDuplicateWebhookEvent(dedupKey)) {
    return {
      success: true,
      provider,
      eventType,
      handled: false,
      details: { resolution: "duplicate_suppressed" },
    };
  }
  markWebhookEventSeen(dedupKey);

  const leverData = parsedPayload.success ? parsedPayload.data.data : undefined;
  const candidateId =
    leverData && typeof leverData.candidateId === "string"
      ? leverData.candidateId
      : undefined;

  const sourceMetadata: Record<string, unknown> =
    provider === "greenhouse"
      ? {
          action: eventType,
          hasCandidate:
            Boolean(payload.payload) &&
            typeof payload.payload === "object" &&
            "candidate" in (payload.payload as Record<string, unknown>),
        }
      : {
          event: eventType,
          ...(candidateId ? { candidateId } : {}),
          hasData: Boolean(payload.data),
        };

  const resolved = resolveApplicationForWebhookEvent(
    payload,
    explicitApplicationId,
  );

  if (!resolved) {
    return {
      success: true,
      provider,
      eventType,
      handled: false,
      details: {
        ...sourceMetadata,
        ...(explicitApplicationId
          ? { applicationId: explicitApplicationId }
          : {}),
        resolution: "unmatched",
      },
    };
  }

  const normalizedEventType = eventType.toLowerCase();
  const reason = `ATS webhook event (${provider}): ${eventType}`;
  const previousState = resolved.application.internalState;

  if (normalizedEventType.includes("interview")) {
    const updated = transitionApplicationStatus(resolved.userId, {
      applicationId: resolved.application.id,
      targetUiStatus: "Interview",
      reason,
    });
    return {
      success: true,
      provider,
      eventType,
      handled: true,
      details: {
        ...sourceMetadata,
        applicationId: updated.id,
        mappedToUiStatus: "Interview",
        fromState: previousState,
        toState: "INTERVIEW",
      },
    };
  }

  if (normalizedEventType.includes("reject")) {
    const updated = transitionApplicationStatus(resolved.userId, {
      applicationId: resolved.application.id,
      targetUiStatus: "Rejected",
      reason,
    });
    return {
      success: true,
      provider,
      eventType,
      handled: true,
      details: {
        ...sourceMetadata,
        applicationId: updated.id,
        mappedToUiStatus: "Rejected",
        fromState: previousState,
        toState: "REJECTED",
      },
    };
  }

  if (normalizedEventType.includes("assessment")) {
    appendWebhookOnlyEvent(resolved.application, "ASSESSMENT", reason);
    return {
      success: true,
      provider,
      eventType,
      handled: true,
      details: {
        ...sourceMetadata,
        applicationId: resolved.application.id,
        mappedToUiStatus: null,
        fromState: previousState,
        toState: "ASSESSMENT",
        eventOnly: true,
      },
    };
  }

  appendWebhookOnlyEvent(resolved.application, previousState, reason);
  return {
    success: true,
    provider,
    eventType,
    handled: true,
    details: {
      ...sourceMetadata,
      applicationId: resolved.application.id,
      mappedToUiStatus: null,
      fromState: previousState,
      toState: previousState,
      eventOnly: true,
    },
  };
};
