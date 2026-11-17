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
