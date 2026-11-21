import { createHmac, timingSafeEqual } from "node:crypto";

import { atsWebhookPayloadSchema } from "../../schema/nextjob";
import { transitionApplicationStatus } from "./applications-service";
import {
  findWebhookCandidateOwnersInPostgres,
  MAX_WEBHOOK_CANDIDATE_OWNERS,
  requireDurableSync,
} from "./db-persistence";
import { getCandidateConsent } from "./privacy-service";
import {
  assertResourceOwnership,
  computeSha256,
  createId,
  getUserStore,
  listAllUserStores,
  matchTokenSetsOverlapFully,
  toMatchTokens,
} from "./store";
import { runWithWorkspace } from "./workspace-context";

import type { ApplicationItem, UserCareerStore } from "./store";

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
 * `${token}${triggeredAt}` stays valid forever, and the header/raw-body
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

const deriveWebhookEventType = (
  provider: AtsProvider,
  payload: Record<string, unknown>,
): string => {
  const raw = provider === "greenhouse" ? payload.action : payload.event;
  return typeof raw === "string" ? raw : "unknown";
};

/** Delivery metadata that can differ between retries of the same event. */
const VOLATILE_WEBHOOK_KEYS = new Set(["signature"]);

/**
 * JSON with object keys sorted at every level and volatile keys dropped, so
 * two deliveries of the same event serialize identically however the
 * provider orders the fields.
 */
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !VOLATILE_WEBHOOK_KEYS.has(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(
        ([key, nested]) => `${JSON.stringify(key)}:${canonicalJson(nested)}`,
      );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};

/**
 * Stable event identity. The provider's own event id when the payload
 * carries one (Lever sends `id`); otherwise the canonical form of the event
 * (provider + type + application + payload). Kept in memory for a TTL
 * matching the signature replay window, and persisted with the event it
 * produced (`application_event.idempotency_key`).
 */
const computeWebhookDedupKey = (
  provider: AtsProvider,
  payload: Record<string, unknown>,
  explicitApplicationId: string | undefined,
): string => {
  const providerEventId =
    typeof payload.id === "string" && payload.id.trim().length > 0
      ? payload.id.trim()
      : undefined;
  // Lever signs only token + triggeredAt, not the body, and a token is random
  // per delivery. Keying on it means a captured delivery replayed with a
  // rewritten body and a fresh `id` is still a duplicate.
  const leverToken =
    provider === "lever" &&
    typeof payload.token === "string" &&
    payload.token.length > 0
      ? payload.token
      : undefined;
  if (leverToken) {
    return computeSha256(canonicalJson({ provider, leverToken }));
  }
  return computeSha256(
    providerEventId
      ? canonicalJson({ provider, providerEventId })
      : canonicalJson({
          provider,
          eventType: deriveWebhookEventType(provider, payload),
          applicationId: explicitApplicationId,
          payload,
        }),
  );
};

/**
 * Clears the webhook idempotency window (test isolation only).
 */
export const resetWebhookDedupForTesting = (): void => {
  webhookDedupWindow.clear();
};

/**
 * Verifies Lever webhook payload signature.
 * Lever embeds `token`, `triggeredAt` and `signature` inside the JSON body;
 * the signature is HMAC-SHA256 of `${token}${triggeredAt}` keyed with the
 * signature token (Lever API docs, Webhooks > Securing webhooks).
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

  // 1. Lever's documented body-embedded scheme (Lever API docs, Webhooks >
  // Securing webhooks > Request signing): concatenate the payload's own
  // `token` and `triggeredAt`, HMAC-SHA256 with the signature token as the
  // key, compare the hex digest with `signature`. Only those two fields are
  // signed, never the rest of the body, so the body is not authenticated by
  // Lever's design; processAtsWebhookEvent therefore refuses to honour a
  // token twice (the one-time-token replay defense Lever recommends).
  if (
    parsedBody &&
    typeof parsedBody.signature === "string" &&
    typeof parsedBody.token === "string" &&
    parsedBody.token.length > 0 &&
    (typeof parsedBody.triggeredAt === "number" ||
      typeof parsedBody.triggeredAt === "string")
  ) {
    const triggeredAtStr = String(parsedBody.triggeredAt);
    const dataToSign = `${parsedBody.token}${triggeredAtStr}`;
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

  const token =
    typeof payload === "object" && payload && typeof payload.token === "string"
      ? payload.token
      : "";
  const dataToSign = `${token}${triggeredAt}`;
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

/**
 * Whole words, not substrings: "Acme" matches "Acme Cloud Systems" and
 * "Full Stack Engineer" matches "Senior Full-Stack Engineer", but "Eng" no
 * longer matches "Engineer". The PostgreSQL lookup applies the same rule
 * through an index (`findWebhookCandidateOwnersInPostgres`).
 */
const hintMatchesApplicationField = (field: string, hint: string): boolean =>
  matchTokenSetsOverlapFully(toMatchTokens(field), toMatchTokens(hint));

interface ResolvedWebhookApplication {
  userId: string;
  application: ApplicationItem;
}

/**
 * Every application an inbound webhook could target, across `stores`: an
 * explicit `applicationId` matches directly, otherwise both a company and a
 * title hint must match. Hint-incomplete payloads match nothing.
 */
const findWebhookApplicationMatches = (
  payload: Record<string, unknown>,
  explicitApplicationId: string | undefined,
  stores: UserCareerStore[],
): ResolvedWebhookApplication[] => {
  if (explicitApplicationId) {
    for (const store of stores) {
      const application = store.applications.find(
        (candidate) => candidate.id === explicitApplicationId,
      );
      if (application) {
        assertResourceOwnership(
          application.userId,
          store.userId,
          "application",
        );
        return [{ userId: store.userId, application }];
      }
    }
    return [];
  }

  const hints = collectWebhookHintValues(payload);
  // Hint matching requires BOTH a company and a title hint: a title-only or
  // company-only payload is too weak to attribute an application conservatively.
  if (hints.companies.length === 0 || hints.titles.length === 0) {
    return [];
  }

  const matches: ResolvedWebhookApplication[] = [];
  for (const store of stores) {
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
  return matches;
};

/**
 * Resolves the application targeted by an inbound webhook without an
 * authenticated session. Conservative: ambiguous, hint-incomplete, or
 * unmatched payloads resolve to `null` and are acknowledged without mutation.
 */
const resolveApplicationForWebhookEvent = (
  payload: Record<string, unknown>,
  explicitApplicationId: string | undefined,
  stores: UserCareerStore[],
): ResolvedWebhookApplication | null => {
  const matches = findWebhookApplicationMatches(
    payload,
    explicitApplicationId,
    stores,
  );
  return matches.length === 1 ? matches[0]! : null;
};

/** Marks the event a delivery just added with that delivery's identity. */
const tagNewestEvent = (application: ApplicationItem, key: string): void => {
  const newest = application.events[0];
  if (newest) {
    newest.idempotencyKey = key;
  }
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
/**
 * Applies a verified ATS webhook to the matching application in `stores`
 * (default: every store this process can see, which inside a workspace scope
 * is that scope's store only).
 */
export const processAtsWebhookEvent = (
  provider: AtsProvider,
  payload: Record<string, unknown> | null,
  applicationId?: string,
  stores?: UserCareerStore[],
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

  const eventType = deriveWebhookEventType(provider, payload);

  // Idempotency: providers retry deliveries, and an in-window replay of a
  // correctly signed event must not re-fire transitions or duplicate events.
  const dedupKey = computeWebhookDedupKey(
    provider,
    payload,
    explicitApplicationId,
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
    stores ?? listAllUserStores(),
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

  // Durable idempotency: the event this delivery produced is persisted with
  // its key and hydrated back with the workspace on every instance, so a
  // provider retry after a lost write race (or any replay) is a no-op.
  if (
    resolved.application.events.some(
      (event) => event.idempotencyKey === dedupKey,
    )
  ) {
    return {
      success: true,
      provider,
      eventType,
      handled: false,
      details: { resolution: "duplicate_suppressed" },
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
    tagNewestEvent(resolved.application, dedupKey);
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
    tagNewestEvent(resolved.application, dedupKey);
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
    tagNewestEvent(resolved.application, dedupKey);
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
  tagNewestEvent(resolved.application, dedupKey);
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

/**
 * Processes a verified ATS webhook against persisted data. Without a
 * database (tests, offline dev) this is `processAtsWebhookEvent` over the
 * process stores. With one, the candidate owners come from PostgreSQL, each
 * owner's workspace is loaded and searched, and the event is applied and
 * persisted only when exactly one application matches across all of them.
 * Anything else is acknowledged without touching any workspace.
 */
export const processAtsWebhookEventDurably = async (
  provider: AtsProvider,
  payload: Record<string, unknown> | null,
): Promise<AtsWebhookProcessResult> => {
  if (!process.env.DATABASE_URL || !payload) {
    return processAtsWebhookEvent(provider, payload);
  }

  const parsedPayload = atsWebhookPayloadSchema.safeParse(payload);
  const explicitApplicationId = parsedPayload.success
    ? parsedPayload.data.applicationId
    : undefined;
  const owners = await findWebhookCandidateOwnersInPostgres({
    applicationId: explicitApplicationId,
    ...collectWebhookHintValues(payload),
  });

  // Count matching applications per owner; attribution needs exactly one in
  // total, never "one owner with a match" (that owner's match may be one of
  // several across owners).
  const matchingOwners: string[] = [];
  let totalMatches = 0;
  // An owner without data-processing consent is never loaded or changed
  // (#326). Dropping them from the count could make another owner's match
  // look unique, so any such candidate leaves the delivery unapplied.
  let hasNonConsentingCandidate = false;
  if (owners.length <= MAX_WEBHOOK_CANDIDATE_OWNERS) {
    for (const ownerId of owners) {
      if (!(await getCandidateConsent(ownerId)).dataProcessingConsent) {
        hasNonConsentingCandidate = true;
        continue;
      }
      const matches = await runWithWorkspace(ownerId, async () =>
        findWebhookApplicationMatches(payload, explicitApplicationId, [
          getUserStore(ownerId),
        ]),
      );
      if (matches.length > 0) {
        matchingOwners.push(ownerId);
        totalMatches += matches.length;
      }
    }
  }

  const ownerId = matchingOwners[0];
  if (hasNonConsentingCandidate || totalMatches !== 1 || !ownerId) {
    // Ambiguous or unmatched: acknowledge, search nothing, mutate nothing.
    return processAtsWebhookEvent(provider, payload, undefined, []);
  }

  return runWithWorkspace(ownerId, async () => {
    const result = processAtsWebhookEvent(provider, payload);
    if (!result.handled) {
      return result;
    }
    try {
      await requireDurableSync(ownerId);
    } catch (error) {
      // Not persisted: forget the event so the provider's retry applies it,
      // instead of being suppressed as a duplicate of a write that never
      // landed.
      webhookDedupWindow.delete(
        computeWebhookDedupKey(provider, payload, explicitApplicationId),
      );
      throw error;
    }
    return result;
  });
};
