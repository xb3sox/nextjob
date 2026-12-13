import { and, eq, inArray, isNull, or, sql } from "@workspace/db";
import { jobListing } from "@workspace/db/schema";

import { publicCatalogConditions } from "./db-persistence";
import { toRawJobListing } from "./job-listing-row";
import { normalizeJobSearch, rankJobsForUser } from "./jobs-service";
import {
  computeJobFingerprint,
  filterReadableJobs,
  getUserStore,
  listUnpersistedJobListings,
} from "./store";

import type { ListJobsFilter } from "./jobs-service";
import type { JobWithFitItem } from "./store";
import type { SQL } from "@workspace/db";

/**
 * Find Jobs from PostgreSQL (#510). SQL narrows the catalog with indexed,
 * superset-safe conditions; `rankJobsForUser` then applies the exact filters,
 * the fit score and the ranking, so the result equals `listJobsWithFitForUser`
 * over a fully loaded catalog.
 */
export const listJobsWithFitForUserFromDb = async (
  userId: string,
  filter: ListJobsFilter = {},
): Promise<JobWithFitItem[]> => {
  const { db } = await import("@workspace/db/server");
  const store = getUserStore(userId);
  const savedIds = [...store.savedJobIds];
  if (filter.savedOnly && savedIds.length === 0) {
    return [];
  }

  // Public listings, this user's captures, and any public listing the user
  // saved: hydration loads saved listings by id, samples included.
  const visible = or(
    and(...publicCatalogConditions()),
    eq(jobListing.capturedByUserId, userId),
    savedIds.length
      ? and(
          isNull(jobListing.capturedByUserId),
          inArray(jobListing.id, savedIds),
        )
      : undefined,
  );
  const rows = await db
    .select()
    .from(jobListing)
    .where(and(visible, ...candidateConditions(filter, savedIds)));

  // Listings this process holds but has not written yet (samples in dev and
  // tests, a capture in flight) take part exactly as the in-memory path sees
  // them.
  const unpersisted = listUnpersistedJobListings();
  const unpersistedIds = new Set(unpersisted.map((job) => job.id));
  const candidates = filterReadableJobs(
    [
      ...rows.filter((row) => !unpersistedIds.has(row.id)).map(toRawJobListing),
      ...unpersisted,
    ],
    userId,
    filter.savedOnly,
  );
  if (candidates.length === 0) {
    return [];
  }

  // Duplicate groups span every visible listing with a candidate's key,
  // whatever the filters, as they do over the whole catalog. The stored
  // `fingerprint` is `computeJobFingerprint` of the same fields.
  const fingerprints = [
    ...new Set([
      ...rows.map((row) => row.fingerprint),
      ...candidates.map((job) =>
        computeJobFingerprint(job.company, job.title, job.location),
      ),
    ]),
  ];
  const groupRows = fingerprints.length
    ? await db
        .select()
        .from(jobListing)
        .where(and(visible, inArray(jobListing.fingerprint, fingerprints)))
    : [];
  const groupCatalog = filterReadableJobs(
    [
      ...groupRows
        .filter((row) => !unpersistedIds.has(row.id))
        .map(toRawJobListing),
      ...unpersisted,
    ],
    userId,
    filter.savedOnly,
  );

  return rankJobsForUser(userId, candidates, groupCatalog, filter);
};

/**
 * Rows the old connector wrote. `toRawJobListing` may rewrite their work
 * mode and employment type, so those filters must keep them as candidates.
 */
const legacyImport = and(
  isNull(jobListing.feedBoard),
  isNull(jobListing.capturedByUserId),
  sql`${jobListing.id} ~ '^job-(remotive|greenhouse|lever)-live-'`,
);

/**
 * A filter number compared as `numeric`: a fraction or a value beyond the
 * integer columns' range compares as JS does instead of failing the query.
 */
const numeric = (value: number): SQL => sql`${String(value)}::numeric`;

/** Escapes LIKE wildcards so the search text matches literally. */
const likeLiteral = (text: string): string => text.replace(/[\\%_]/g, "\\$&");

/**
 * Conditions every listing the in-memory filters keep also meets. They may
 * keep more (the exact filters run afterwards), never fewer.
 */
const candidateConditions = (
  filter: ListJobsFilter,
  savedIds: string[],
): (SQL | undefined)[] => {
  const conditions: (SQL | undefined)[] = [];

  if (filter.savedOnly) {
    // Saved jobs show whatever their status or duplicate state.
    conditions.push(inArray(jobListing.id, savedIds));
  } else {
    conditions.push(sql`${jobListing.status} <> 'unlisted'`);
    if (!filter.includeExpired) {
      conditions.push(sql`${jobListing.status} <> 'expired'`);
    }
  }

  if (filter.workMode && filter.workMode !== "all") {
    // Any requested text: an unknown mode simply matches nothing.
    conditions.push(
      or(sql`${jobListing.workMode} = ${filter.workMode}`, legacyImport),
    );
  }

  if (filter.employmentType && filter.employmentType !== "all") {
    const requested = filter.employmentType
      .split(",")
      .map((value) => value.trim().toLowerCase().replace(/_/g, "-"))
      .filter((token) => token && token !== "all");
    if (requested.length > 0) {
      conditions.push(
        or(
          sql`replace(lower(btrim(${jobListing.employmentType}, E' \\t\\n\\r\\f\\v')), '_', '-') in (${sql.join(
            requested.map((token) => sql`${token}`),
            sql`, `,
          )})`,
          legacyImport,
        ),
      );
    }
  }

  if (filter.salaryMin !== undefined && filter.salaryMin > 0) {
    conditions.push(
      sql`coalesce(${jobListing.salaryMax}, ${jobListing.salaryMin}) >= ${numeric(filter.salaryMin)}`,
    );
  }

  if (filter.salaryMax !== undefined && filter.salaryMax > 0) {
    conditions.push(
      sql`coalesce(${jobListing.salaryMin}, ${jobListing.salaryMax}) <= ${numeric(filter.salaryMax)}`,
    );
  }

  if (filter.maxExperienceYears !== undefined) {
    conditions.push(
      sql`${jobListing.minimumYearsExperience} <= ${numeric(filter.maxExperienceYears)}`,
    );
  }

  if (filter.sponsorshipOnly) {
    conditions.push(eq(jobListing.visaSponsorship, true));
  }

  const query = normalizeJobSearch(filter.search);
  if (query) {
    // Trigram-indexed. A row written before the key existed stays a candidate.
    conditions.push(
      or(
        isNull(jobListing.searchKey),
        sql`${jobListing.searchKey} like ${`%${likeLiteral(query)}%`}`,
      ),
    );
  }

  return conditions;
};
