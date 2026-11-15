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
