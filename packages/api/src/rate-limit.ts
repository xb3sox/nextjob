import { createMiddleware } from "hono/factory";
import { isIP } from "node:net";

import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { incrementSharedCounter } from "./lib/shared-counter";

import type { User } from "@workspace/auth";

/**
 * What a limiter does when the shared counter store cannot be reached:
 * `"deny"` refuses the request (503), for routes that cost money or invite
 * abuse; `"allow"` lets it through, for cheap routes that must keep working.
 */
export type RateLimitStoreErrorMode = "deny" | "allow";

const rateLimited = () =>
  new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
    code: "error.rateLimited",
    message:
      "Too many requests. Please wait a few minutes before trying again.",
  });

/**
 * One request against a counter every API instance shares (PostgreSQL,
 * fixed windows on the database clock). Returns whether it is within
 * `limit`. A fixed window can admit up to twice the limit across one
 * window boundary; every limit here is a cost guard, not a quota.
 */
const isWithinSharedLimit = async ({
  key,
  userId,
  limit,
  windowMs,
  onStoreError,
}: {
  key: string;
  userId: string | null;
  limit: number;
  windowMs: number;
  onStoreError: RateLimitStoreErrorMode;
}): Promise<boolean> => {
  try {
    return (await incrementSharedCounter({ key, windowMs, userId })) <= limit;
  } catch (error) {
    logger.error("Shared rate limit store unavailable", {
      key,
      onStoreError,
      error,
    });
    if (onStoreError === "allow") {
      return true;
    }
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.serviceUnavailable",
      message:
        "This feature is temporarily unavailable. Please try again shortly.",
    });
  }
};

export interface UserRateLimitOptions {
  /** Maximum requests allowed per user within the sliding window. */
  limit: number;
  /** Sliding window duration in milliseconds. */
  windowMs: number;
  /**
   * Budget the request counts against. Every mount that names the same
   * bucket shares one window per user. Mounts that name no bucket share the
   * default `"ai"` bucket: the AI routes, plus a few deterministic routes
   * that have always shared it (conversational update, autopilot tick,
   * interview story and session writes, push registration). Routes that
   * must never spend that budget name their own bucket.
   */
  bucket: string;
  /** See `RateLimitStoreErrorMode`. Defaults to `"deny"`. */
  onStoreError: RateLimitStoreErrorMode;
}

export const DEFAULT_USER_RATE_LIMIT_BUCKET = "ai";

// In-memory sliding-window bookkeeping: bucket -> userId -> request
// timestamps. Sufficient for a single API instance; swap for a shared store
// when horizontally scaling (debt D-05).
// shortcut: pruning uses the mounting middleware's windowMs, so every mount
// that shares a bucket must use the same windowMs.
const userRateLimitBuckets = new Map<string, Map<string, number[]>>();

const getBucketWindows = (bucket: string): Map<string, number[]> => {
  const existing = userRateLimitBuckets.get(bucket);
  if (existing) {
    return existing;
  }
  const created = new Map<string, number[]>();
  userRateLimitBuckets.set(bucket, created);
  return created;
};

/**
 * Per-user rate limiter for expensive routes (AI imports, AI tailoring,
 * conversational updates) and, in their own buckets, for heavy non-AI
 * routes such as full Postgres syncs. Must be mounted after `enforceAuth`
 * since it keys on the authenticated user ID.
 *
 * With a database configured, every API instance counts against one shared
 * fixed window. Without one (tests, single-process dev), it keeps the
 * in-memory sliding window.
 */
export const enforceUserRateLimit = ({
  limit = 20,
  windowMs = 10 * 60 * 1000,
  bucket = DEFAULT_USER_RATE_LIMIT_BUCKET,
  onStoreError = "deny",
}: Partial<UserRateLimitOptions> = {}) =>
  createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const userId = c.var.user.id;

    if (process.env.DATABASE_URL) {
      const allowed = await isWithinSharedLimit({
        key: `user:${bucket}:${userId}`,
        userId,
        limit,
        windowMs,
        onStoreError,
      });
      if (!allowed) {
        throw rateLimited();
      }
      await next();
      return;
    }

    const now = Date.now();
    const userRateLimitWindows = getBucketWindows(bucket);

    // Prune fully-expired entries so the map does not grow forever per user.
    for (const [entryUser, timestamps] of userRateLimitWindows) {
      const live = timestamps.filter((timestamp) => now - timestamp < windowMs);
      if (live.length === 0) {
        userRateLimitWindows.delete(entryUser);
      } else if (live.length !== timestamps.length) {
        userRateLimitWindows.set(entryUser, live);
      }
    }

    const window = (userRateLimitWindows.get(userId) ?? []).filter(
      (timestamp) => now - timestamp < windowMs,
    );

    if (window.length >= limit) {
      throw new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
        code: "error.rateLimited",
        message:
          "Too many requests. Please wait a few minutes before trying again.",
      });
    }

    window.push(now);
    userRateLimitWindows.set(userId, window);

    await next();
  });

// In-memory sliding-window bookkeeping: client IP -> request timestamps.
// Same single-instance scope as the per-user limiter above.
const guestIpRateLimitWindows = new Map<string, number[]>();

const MAX_GUEST_IP_WINDOWS = 10_000;

export interface GuestRateLimitOptions {
  /** Maximum requests allowed per client IP within the sliding window. */
  limit: number;
  /** Sliding window duration in milliseconds. */
  windowMs: number;
}

/**
 * The one header the deployment's edge sets to the client IP, overwriting
 * whatever the client sent. Any other IP header can be forged by the client,
 * so only this one is read. `x-real-ip` is right on Vercel; set
 * `TRUSTED_CLIENT_IP_HEADER` for other platforms (`cf-connecting-ip` behind
 * Cloudflare, `fly-client-ip` on Fly).
 */
const trustedClientIpHeader = (): string =>
  (process.env.TRUSTED_CLIENT_IP_HEADER ?? "x-real-ip").trim().toLowerCase();

/** The one shared guest bucket for requests with no edge-set client IP. */
const UNATTRIBUTED_GUEST = "unattributed";

/**
 * Unauthenticated counterpart to `enforceUserRateLimit`, keyed on the
 * client IP. Platform IP headers are preferred; the rightmost
 * X-Forwarded-For hop (closest proxy, least spoofable) is the fallback.
 * Clients with no attributable IP share a single conservative bucket —
 * production platforms always inject an IP header, so this only contains
 * header-stripping clients in practice. Guards the guest preview route
 * from automated quota exhaustion.
 *
 * Eviction: expired entries are pruned on every call and, if the map is
 * still saturated, the oldest insertion is evicted — a flood of spoofed
 * XFF values can churn entries but can never permanently disable the
 * limiter for fresh clients.
 */
export const enforceGuestIpRateLimit = ({
  limit = 10,
  windowMs = 10 * 60 * 1000,
}: Partial<GuestRateLimitOptions> = {}) =>
  createMiddleware(async (c, next) => {
    // Only the edge-set header counts, and only as a well-formed address.
    // Anything else (no header, X-Forwarded-For, garbage) shares a single
    // bucket, so a client cannot mint fresh keys to escape the limit.
    const edgeIp = c.req.header(trustedClientIpHeader())?.trim() ?? "";
    const ip = isIP(edgeIp) === 0 ? UNATTRIBUTED_GUEST : edgeIp.toLowerCase();

    if (process.env.DATABASE_URL) {
      // Guest routes are the open abuse surface: refuse when uncounted.
      const allowed = await isWithinSharedLimit({
        key: `guest:${ip}`,
        userId: null,
        limit,
        windowMs,
        onStoreError: "deny",
      });
      if (!allowed) {
        throw rateLimited();
      }
      await next();
      return;
    }

    const now = Date.now();

    // Prune expired entries first so stale IPs free capacity for new ones.
    for (const [entryIp, timestamps] of guestIpRateLimitWindows) {
      const live = timestamps.filter((timestamp) => now - timestamp < windowMs);
      if (live.length === 0) {
        guestIpRateLimitWindows.delete(entryIp);
      } else if (live.length !== timestamps.length) {
        guestIpRateLimitWindows.set(entryIp, live);
      }
    }

    const window = (guestIpRateLimitWindows.get(ip) ?? []).filter(
      (timestamp) => now - timestamp < windowMs,
    );

    if (window.length >= limit) {
      throw new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
        code: "error.rateLimited",
        message:
          "Too many requests. Please wait a few minutes before trying again.",
      });
    }

    window.push(now);
    guestIpRateLimitWindows.set(ip, window);

    // Still saturated (all entries live within the window): evict the
    // oldest insertion so the limiter keeps enforcing for everyone.
    while (guestIpRateLimitWindows.size > MAX_GUEST_IP_WINDOWS) {
      const oldest = guestIpRateLimitWindows.keys().next();
      if (oldest.done) break;
      guestIpRateLimitWindows.delete(oldest.value);
    }

    await next();
  });
