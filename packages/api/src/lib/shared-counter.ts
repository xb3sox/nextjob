import { sql } from "@workspace/db";

import type { SQL } from "@workspace/db";

/**
 * Counters shared by every API instance, in PostgreSQL
 * (`rate_limit_counter`). Each change is one atomic statement, and windows
 * come from the database clock, so instances with skewed clocks still agree.
 */

/** The only window of a lifetime budget: the Unix epoch. */
const LIFETIME_WINDOW_SQL = sql`(to_timestamp(0) at time zone 'UTC')`;

/** Start of the fixed `windowMs` window that contains the database's now. */
const fixedWindowStartSql = (windowMs: number): SQL =>
  sql`(to_timestamp(floor(extract(epoch from clock_timestamp()) * 1000 / ${windowMs}::double precision) * ${windowMs}::double precision / 1000.0) at time zone 'UTC')`;

const windowStartSql = (windowMs: number | null): SQL =>
  windowMs === null ? LIFETIME_WINDOW_SQL : fixedWindowStartSql(windowMs);

export interface SharedCounterKey {
  key: string;
  /** Fixed window length, or `null` for a lifetime budget. */
  windowMs: number | null;
  /** Owner, so the counter is deleted with the account. Null for guests. */
  userId?: string | null;
}

/** Adds one to the counter for the current window; returns the new count. */
export const incrementSharedCounter = async ({
  key,
  windowMs,
  userId = null,
}: SharedCounterKey): Promise<number> => {
  const { db } = await import("@workspace/db/server");
  const rows = await db.execute<{ count: number }>(
    sql`insert into "rate_limit_counter" ("key", "window_start", "count", "user_id")
        values (${key}, ${windowStartSql(windowMs)}, 1, ${userId})
        on conflict ("key", "window_start")
        do update set "count" = "rate_limit_counter"."count" + 1
        returning "count"`,
  );
  const count = rows[0]?.count;
  if (typeof count !== "number") {
    throw new Error(`Shared counter ${key} returned no count`);
  }
  return count;
};

/** Takes one back from the counter for the current window, never below 0. */
export const decrementSharedCounter = async ({
  key,
  windowMs,
}: SharedCounterKey): Promise<void> => {
  const { db } = await import("@workspace/db/server");
  await db.execute(
    sql`update "rate_limit_counter"
        set "count" = greatest("count" - 1, 0)
        where "key" = ${key} and "window_start" = ${windowStartSql(windowMs)}`,
  );
};

/**
 * Deletes fixed windows that ended more than two days ago (daily cron).
 * Lifetime budgets are kept. Every fixed window in use is far shorter.
 */
export const purgeExpiredSharedCounters = async (): Promise<number> => {
  if (!process.env.DATABASE_URL) {
    return 0;
  }
  const { db } = await import("@workspace/db/server");
  const rows = await db.execute<{ key: string }>(
    sql`delete from "rate_limit_counter"
        where "window_start" > ${LIFETIME_WINDOW_SQL}
          and "window_start" < (now() at time zone 'UTC') - interval '2 days'
        returning "key"`,
  );
  // Capture claims: a stored listing counts by itself, and an unfinished
  // claim stopped counting long ago.
  const claims = await db.execute<{ job_id: string }>(
    sql`delete from "capture_claim"
        where "created_at" < now() - interval '1 day'
        returning "job_id"`,
  );
  return rows.length + claims.length;
};
