import { createMiddleware } from "hono/factory";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import type { User } from "@workspace/auth";

export interface UserRateLimitOptions {
  /** Maximum requests allowed per user within the sliding window. */
  limit: number;
  /** Sliding window duration in milliseconds. */
  windowMs: number;
}

// In-memory sliding-window bookkeeping: userId -> request timestamps.
// Sufficient for a single API instance; swap for a shared store when
// horizontally scaling.
const userRateLimitWindows = new Map<string, number[]>();

/**
 * In-memory per-user sliding-window rate limiter for expensive routes
 * (AI imports, AI tailoring, conversational updates). Must be mounted after
 * `enforceAuth` since it keys on the authenticated user ID.
 */
export const enforceUserRateLimit = ({
  limit = 20,
  windowMs = 10 * 60 * 1000,
}: Partial<UserRateLimitOptions> = {}) =>
  createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const userId = c.var.user.id;
    const now = Date.now();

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
 * Unauthenticated counterpart to `enforceUserRateLimit`, keyed on the
 * client IP (first X-Forwarded-For hop). Guards the guest preview route
 * from automated quota exhaustion; the map is bounded so unknown-spoofed
 * IPs cannot grow it indefinitely.
 */
export const enforceGuestIpRateLimit = ({
  limit = 10,
  windowMs = 10 * 60 * 1000,
}: Partial<GuestRateLimitOptions> = {}) =>
  createMiddleware(async (c, next) => {
    const forwarded = c.req.header("x-forwarded-for") ?? "";
    const ip = forwarded.split(",")[0]?.trim() || "unknown";
    const now = Date.now();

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
    if (
      guestIpRateLimitWindows.size < MAX_GUEST_IP_WINDOWS ||
      guestIpRateLimitWindows.has(ip)
    ) {
      guestIpRateLimitWindows.set(ip, window);
    }

    await next();
  });
