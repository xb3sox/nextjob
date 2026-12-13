import { and, asc, eq, inArray, isNull, lt, or, sql } from "@workspace/db";
import { jobBoardRefresh, jobListing } from "@workspace/db/schema";
import { logger } from "@workspace/shared/logger";

import {
  boardKey,
  configuredJobBoards,
  importedBoardKey,
} from "./job-board-permissions";
import {
  legacySkills,
  toJobListingRow,
  toRawJobListing,
} from "./job-listing-row";
import { visitBoard } from "./public-job-boards";
import {
  getGlobalJobCatalog,
  getVisibleJobCatalog,
  mergePersistedJobListings,
  upsertGlobalJobListings,
} from "./store";

import type { PublicJobBoard } from "./job-board-permissions";
import type { RawJobListing } from "./store";

async function refresh(
  board: PublicJobBoard,
  previous: RawJobListing[],
  verifiedAt: string,
) {
  const result = await visitBoard(board, previous, verifiedAt);
  const closed = new Set(result.closedIds);
  const unlisted = new Set(result.unlistedIds);
  const known = new Map(previous.map((job) => [job.id, job]));
  return [
    ...new Map(
      [
        ...result.listings.map((job) => ({
          ...job,
          firstSeenAt: known.get(job.id)?.firstSeenAt ?? verifiedAt,
        })),
        ...previous
          .filter((job) => closed.has(job.id) || unlisted.has(job.id))
          .map((job): RawJobListing => ({
            ...job,
            status: closed.has(job.id) ? "expired" : "unlisted",
            feedBoard: boardKey(board),
            lastVerifiedAt: verifiedAt,
          })),
      ].map((job) => [job.id, job]),
    ).values(),
  ];
}

/** Repair only identifiable legacy connector output, including Remotive after
 * opt-out. No candidate references or privately owned captures are rewritten. */
export async function repairLegacyJobBoardFacts() {
  if (!process.env.DATABASE_URL) return 0;
  const { db } = await import("@workspace/db/server");
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(jobListing)
      .where(
        and(
          isNull(jobListing.capturedByUserId),
          isNull(jobListing.feedBoard),
          sql`${jobListing.id} ~ '^job-(remotive|greenhouse|lever)-live-'`,
          or(
            ...legacySkills.map(([required, preferred]) =>
              and(
                sql`${jobListing.requiredSkills} = ${JSON.stringify(required)}::jsonb`,
                sql`${jobListing.preferredSkills} = ${JSON.stringify(preferred)}::jsonb`,
              ),
            ),
          ),
        ),
      )
      .limit(200)
      .for("update", { skipLocked: true });
    let count = 0;
    for (const row of rows) {
      const corrected = toRawJobListing(row);
      if (!corrected.feedBoard) continue;
      const facts = toJobListingRow(corrected);
      await tx
        .update(jobListing)
        .set({
          feedBoard: facts.feedBoard,
          requiredSkills: facts.requiredSkills,
          preferredSkills: facts.preferredSkills,
          minimumYearsExperience: facts.minimumYearsExperience,
          visaSponsorship: facts.visaSponsorship,
          seniorityLevel: facts.seniorityLevel,
          employmentType: facts.employmentType,
          workMode: facts.workMode,
          allowedCountries: facts.allowedCountries,
          salaryCurrency: facts.salaryCurrency,
          searchKey: facts.searchKey,
          roleFamily: row.roleFamily === "Engineering" ? null : row.roleFamily,
          postedAt: null,
        })
        .where(eq(jobListing.id, row.id));
      count++;
    }
    return count;
  });
}

const BATCH_SIZE = 10;

// Keep the original creation time, primary key and owner on conflict. New
// values (including explicit NULLs) come from the same normalized rows as inserts.
const excluded = (column: { name: string }) =>
  sql`excluded.${sql.identifier(column.name)}`;
const refreshedColumns = {
  sourceName: excluded(jobListing.sourceName),
  sourceUrl: excluded(jobListing.sourceUrl),
  title: excluded(jobListing.title),
  companyName: excluded(jobListing.companyName),
  fingerprint: excluded(jobListing.fingerprint),
  roleFamily: sql`case when ${jobListing.feedBoard} is null and ${jobListing.roleFamily} = 'Engineering' then null else ${jobListing.roleFamily} end`,
  locationCountry: excluded(jobListing.locationCountry),
  remote: excluded(jobListing.remote),
  workMode: excluded(jobListing.workMode),
  employmentType: excluded(jobListing.employmentType),
  seniorityLevel: excluded(jobListing.seniorityLevel),
  description: excluded(jobListing.description),
  requiredSkills: excluded(jobListing.requiredSkills),
  preferredSkills: excluded(jobListing.preferredSkills),
  minimumYearsExperience: excluded(jobListing.minimumYearsExperience),
  minimumDegree: excluded(jobListing.minimumDegree),
  salaryMin: excluded(jobListing.salaryMin),
  salaryMax: excluded(jobListing.salaryMax),
  salaryCurrency: excluded(jobListing.salaryCurrency),
  visaSponsorship: excluded(jobListing.visaSponsorship),
  allowedCountries: excluded(jobListing.allowedCountries),
  postedAt: excluded(jobListing.postedAt),
  status: excluded(jobListing.status),
  feedBoard: excluded(jobListing.feedBoard),
  lastVerifiedAt: excluded(jobListing.lastVerifiedAt),
  postingFlags: excluded(jobListing.postingFlags),
  searchKey: excluded(jobListing.searchKey),
};

async function drainQueue(boards: PublicJobBoard[], now: Date) {
  const { db } = await import("@workspace/db/server");
  const day = now.toISOString().slice(0, 10);
  const byKey = new Map(boards.map((board) => [boardKey(board), board]));
  await db
    .insert(jobBoardRefresh)
    .values(
      boards.map((board) => ({
        id: `${day}:${boardKey(board)}`,
        boardKey: boardKey(board),
        day,
      })),
    )
    .onConflictDoNothing();
  const available = and(
    eq(jobBoardRefresh.day, day),
    isNull(jobBoardRefresh.completedAt),
    or(isNull(jobBoardRefresh.leaseUntil), lt(jobBoardRefresh.leaseUntil, now)),
    inArray(jobBoardRefresh.boardKey, [...byKey.keys()]),
  );
  const leaseUntil = new Date(now.getTime() + 15 * 60_000);
  const claimed = await db.transaction(async (tx) => {
    const pending = await tx
      .select()
      .from(jobBoardRefresh)
      .where(available)
      .orderBy(
        sql`${jobBoardRefresh.leaseUntil} asc nulls first`,
        asc(jobBoardRefresh.id),
      )
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true });
    if (!pending.length) return [];
    return tx
      .update(jobBoardRefresh)
      .set({ leaseUntil })
      .where(
        inArray(
          jobBoardRefresh.id,
          pending.map((job) => job.id),
        ),
      )
      .returning();
  });
  let addedCount = 0;
  const sources: string[] = [];
  for (const job of claimed) {
    const board = byKey.get(job.boardKey);
    if (!board) continue;
    try {
      const legacy =
        board.provider === "greenhouse"
          ? `Greenhouse Public Board (${board.board})`
          : `Lever Public Feed (${board.board})`;
      const rows = await db
        .select()
        .from(jobListing)
        .where(
          and(
            isNull(jobListing.capturedByUserId),
            or(
              eq(jobListing.feedBoard, job.boardKey),
              eq(jobListing.sourceName, legacy),
            ),
          ),
        );
      const previous = rows
        .map(toRawJobListing)
        .filter((row) => importedBoardKey(row) === job.boardKey);
      const updates = await refresh(board, previous, now.toISOString());
      const written = await db.transaction(async (tx) => {
        // Fence the former lease holder before writing either listings or completion.
        const done = await tx
          .update(jobBoardRefresh)
          .set({ completedAt: new Date() })
          .where(
            and(
              eq(jobBoardRefresh.id, job.id),
              eq(jobBoardRefresh.leaseUntil, leaseUntil),
              isNull(jobBoardRefresh.completedAt),
            ),
          )
          .returning({ id: jobBoardRefresh.id });
        if (!done.length) return [];
        const written = new Set<string>();
        for (let offset = 0; offset < updates.length; offset += 200) {
          const batch = updates.slice(offset, offset + 200);
          const changed = await tx
            .insert(jobListing)
            .values(batch.map(toJobListingRow))
            .onConflictDoUpdate({
              target: jobListing.id,
              set: refreshedColumns,
              setWhere: and(
                isNull(jobListing.capturedByUserId),
                or(
                  isNull(jobListing.feedBoard),
                  eq(jobListing.feedBoard, job.boardKey),
                ),
                or(
                  isNull(jobListing.lastVerifiedAt),
                  lt(jobListing.lastVerifiedAt, now),
                ),
              ),
            })
            .returning({ id: jobListing.id });
          for (const row of changed) written.add(row.id);
        }
        return updates.filter((row) => written.has(row.id));
      });
      const existingIds = new Set(previous.map((listing) => listing.id));
      addedCount += written.filter(
        (listing) => !existingIds.has(listing.id),
      ).length;
      mergePersistedJobListings(written);
      sources.push(board.company);
    } catch {
      // No partial result is committed. Failed work is eligible again after its lease.
      logger.warn("Public job board refresh failed", { board: job.boardKey });
    }
  }
  await db
    .delete(jobBoardRefresh)
    .where(
      lt(
        jobBoardRefresh.day,
        new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10),
      ),
    );
  return { addedCount, sources };
}

/** The existing hourly cron wakes this daily per-board queue; workers only
 * contact boards the employer explicitly authorized the operator to display. */
export async function runJobBoardRefresh() {
  const boards = configuredJobBoards();
  if (!boards.length) return { addedCount: 0, sources: [] as string[] };
  const now = new Date();
  if (process.env.DATABASE_URL) return drainQueue(boards, now);
  // The deployed lane requires durable claims and a shared catalog.
  if (process.env.NODE_ENV === "production")
    throw new Error("A database is required for board refresh");
  const sources: string[] = [];
  let addedCount = 0;
  for (const board of boards) {
    const previous = getGlobalJobCatalog().filter(
      (job) => importedBoardKey(job) === boardKey(board),
    );
    try {
      addedCount += upsertGlobalJobListings(
        await refresh(board, previous, now.toISOString()),
      );
      sources.push(board.company);
    } catch {
      logger.warn("Public job board refresh failed", {
        board: boardKey(board),
      });
    }
  }
  return { addedCount, sources };
}

export async function syncPermittedPublicJobSources(userId: string) {
  const { addedCount, sources } = await runJobBoardRefresh();
  return {
    syncedSource: sources.join(" + ") || "Permitted public boards",
    addedCount,
    totalCatalogCount: getVisibleJobCatalog(userId).length,
    mode: sources.length
      ? ("live_multi_board_api" as const)
      : ("curated_permitted_snapshot" as const),
  };
}
