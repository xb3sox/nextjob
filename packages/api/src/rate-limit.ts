import { createMiddleware } from "hono/factory";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import type { User } from "@workspace/auth";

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
 * In-memory per-user sliding-window rate limiter for expensive routes
 * (AI imports, AI tailoring, conversational updates) and, in their own
 * buckets, for heavy non-AI routes such as full Postgres syncs. Must be
 * mounted after `enforceAuth` since it keys on the authenticated user ID.
 */
export const enforceUserRateLimit = ({
  limit = 20,
  windowMs = 10 * 60 * 1000,
  bucket = DEFAULT_USER_RATE_LIMIT_BUCKET,
}: Partial<UserRateLimitOptions> = {}) =>
  createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const userId = c.var.user.id;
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

/** Platform-injected client-IP headers take precedence over raw XFF. */
const CLIENT_IP_HEADERS = [
  "x-real-ip",
  "cf-connecting-ip",
  "fly-client-ip",
] as const;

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
    const platformIp = CLIENT_IP_HEADERS.map((header) =>
      c.req.header(header),
    ).find((value) => value && value.trim().length > 0);
    const forwarded = c.req.header("x-forwarded-for") ?? "";
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter((hop) => hop.length > 0);
    const ip = platformIp?.trim() ?? hops[hops.length - 1] ?? "unknown";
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
