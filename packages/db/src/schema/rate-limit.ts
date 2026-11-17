import {
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * Shared request counters for rate limits and budgets, so every API
 * instance enforces one limit (debt D-05). One row per key and fixed window;
 * a check is a single atomic upsert that returns the new count.
 *
 * - `window_start` is computed on the database clock. Lifetime budgets use
 *   the Unix epoch as their only window.
 * - `user_id` is set for per-user keys, so a deleted account's counters go
 *   with it; guest (per-IP) keys leave it null.
 */
export const rateLimitCounter = pgTable(
  "rate_limit_counter",
  {
    key: text().notNull(),
    windowStart: timestamp("window_start").notNull(),
    count: integer().notNull().default(0),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart] }),
    index("rate_limit_counter_window_start_idx").on(t.windowStart),
    index("rate_limit_counter_user_id_idx").on(t.userId),
  ],
);

/**
 * A job-capture budget reservation: one row per page a user is capturing,
 * keyed by the capture's stable listing id (owner + URL), so two concurrent
 * captures of one page collide instead of both spending budget. A claim is
 * live for a short time; once its listing is stored the listing itself
 * counts, and a claim left behind by a failed or interrupted capture just
 * expires. Old claims are purged by the daily cron.
 */
export const captureClaim = pgTable(
  "capture_claim",
  {
    jobId: text("job_id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // The attempt holding the claim: only it may give the claim back, so a
    // slow attempt whose claim was taken over cannot release the newer one.
    attempt: text().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("capture_claim_user_id_idx").on(t.userId, t.createdAt)],
);
