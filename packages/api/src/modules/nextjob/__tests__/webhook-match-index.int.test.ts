import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { normalizeToken, toMatchTokens } from "../store";

/**
 * The webhook match words in PostgreSQL (M1d): the migration's SQL split
 * agrees with `toMatchTokens`, and the containment lookup can use the GIN
 * indexes. Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a
 * disposable, migrated database.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

/** The separator class migration 0021 splits stored match keys on. */
const MIGRATION_SEPARATORS = String.raw`'[ \t\n\v\f\r.-]+'`;

const SAMPLES = [
  "Acme Cloud Systems",
  "Senior Full-Stack  Engineer",
  "node.js\tdev-ops\nlead",
  "Acme Inc.",
  "C# / C++ Developer",
  "شركة الأفق للتقنية",
  "مهندس برمجيات أول",
  "",
];

describe.skipIf(!TEST_DATABASE_URL)(
  "webhook match words in PostgreSQL (M1d)",
  () => {
    beforeAll(async () => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
      // Load the database client up front: a cold import under parallel
      // test files can outlast the first test's own timeout.
      await import("@workspace/db/server");
    }, 30_000);

    afterAll(() => {
      delete process.env.DATABASE_URL;
    });

    it("tests the separators the migration actually uses", () => {
      const migrations = join(__dirname, "../../../../../db/migrations");
      const file = readdirSync(migrations).find((name) =>
        name.startsWith("0021_"),
      );
      expect(file).toBeDefined();
      expect(readFileSync(join(migrations, file!), "utf8")).toContain(
        `regexp_split_to_array("source_snapshot"->>'companyKey', ${MIGRATION_SEPARATORS})`,
      );
    });

    it.each(SAMPLES)("splits %j exactly as toMatchTokens does", async (raw) => {
      const { db } = await import("@workspace/db/server");
      const { sql } = await import("@workspace/db");
      const rows = await db.execute<{ words: string[] }>(
        sql`select array(
              select distinct w
              from unnest(regexp_split_to_array(${normalizeToken(raw)}::text, ${sql.raw(MIGRATION_SEPARATORS)})) as w
              where w <> ''
            ) as words`,
      );
      expect([...(rows[0]?.words ?? [])].sort()).toEqual(
        [...toMatchTokens(raw)].sort(),
      );
    });

    it("can answer the lookup from the GIN indexes", async () => {
      const { db } = await import("@workspace/db/server");
      const { sql } = await import("@workspace/db");
      const plan = await db.transaction(async (tx) => {
        // Tiny test tables make a full scan cheapest (sequential, or walking
        // another index); rule both out to see whether the GIN indexes can
        // serve the predicate at all.
        await tx.execute(sql`set local enable_seqscan = off`);
        await tx.execute(sql`set local enable_indexscan = off`);
        return tx.execute<{ "QUERY PLAN": string }>(
          sql`explain select distinct user_id from job_application
              where cardinality(company_tokens) > 0
                and (company_tokens @> array['acme']::text[] or company_tokens <@ array['acme']::text[])
                and cardinality(role_title_tokens) > 0
                and (role_title_tokens @> array['engineer']::text[] or role_title_tokens <@ array['engineer']::text[])`,
        );
      });
      const text = plan.map((row) => row["QUERY PLAN"]).join("\n");
      expect(text).toMatch(
        /Bitmap Index Scan on job_application_(company|role_title)_tokens_idx/,
      );
    });
  },
);
