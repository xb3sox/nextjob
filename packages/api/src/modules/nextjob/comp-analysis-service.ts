import { getUserStore, getVisibleJobCatalog } from "./store";

import type { SalaryCompAnalysis } from "../../schema/nextjob";

/**
 * Salary comp analysis (§3 P2-7): deterministic market bands from the
 * postings the candidate already engaged with (saved + applied). No AI, no
 * external data — the candidate's own saved market evidence, aggregated
 * honestly. Postings without salary data are counted as skipped, never
 * guessed.
 */

interface SalaryBand {
  min: number;
  max: number;
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
};

const bandSummary = (bands: SalaryBand[]) => {
  if (bands.length === 0) return null;
  const midpoints = bands.map((b) => (b.min + b.max) / 2);
  const medianMidpoint = median(midpoints);
  return {
    min: Math.min(...bands.map((b) => b.min)),
    median: medianMidpoint ?? 0,
    max: Math.max(...bands.map((b) => b.max)),
  };
};

export const getSalaryCompAnalysis = (userId: string): SalaryCompAnalysis => {
  const store = getUserStore(userId);

  // Sources: saved postings + postings the candidate applied to (deduped).
  const appliedJobIds = new Set(store.applications.map((app) => app.jobId));
  const relevantIds = new Set([...store.savedJobIds, ...appliedJobIds]);

  const bandsWithCurrency: Array<{
    band: SalaryBand;
    currency: string;
    title: string;
  }> = [];
  let skipped = 0;

  for (const job of getVisibleJobCatalog(userId, true)) {
    if (!relevantIds.has(job.id)) continue;
    if (job.salaryMin === null && job.salaryMax === null) {
      skipped += 1;
      continue;
    }
    bandsWithCurrency.push({
      band: {
        min: job.salaryMin ?? job.salaryMax ?? 0,
        max: job.salaryMax ?? job.salaryMin ?? 0,
      },
      currency: job.salaryCurrency ?? "USD",
      title: job.title,
    });
  }

  // Dominant currency: postings in other currencies are skipped, not
  // converted (no invented exchange rates).
  const currencyCounts = new Map<string, number>();
  for (const entry of bandsWithCurrency) {
    currencyCounts.set(
      entry.currency,
      (currencyCounts.get(entry.currency) ?? 0) + 1,
    );
  }
  const dominantCurrency =
    [...currencyCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const dominantBands = dominantCurrency
    ? bandsWithCurrency.filter((e) => e.currency === dominantCurrency)
    : [];
  const convertedSkipped = bandsWithCurrency.length - dominantBands.length;

  // Role groups: exact title match, top 5 by posting count.
  const byTitle = new Map<string, SalaryBand[]>();
  for (const entry of dominantBands) {
    const list = byTitle.get(entry.title) ?? [];
    list.push(entry.band);
    byTitle.set(entry.title, list);
  }
  const byRole = [...byTitle.entries()]
    .filter(([, bands]) => bands.length > 0)
    .map(([roleTitle, bands]) => ({
      roleTitle,
      count: bands.length,
      ...(bandSummary(bands) ?? { min: 0, median: 0, max: 0 }),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Leverage points: verified claims that carry quantified metrics —
  // the candidate's strongest negotiation evidence.
  const leveragePoints = store.claims
    .filter(
      (claim) =>
        claim.verificationStatus === "verified" &&
        claim.metrics.length > 0 &&
        claim.metrics.some((metric) => /\d/.test(metric)),
    )
    .slice(0, 5)
    .map((claim) =>
      claim.metrics
        .filter((metric) => /\d/.test(metric))
        .slice(0, 1)
        .map((metric) => `${claim.title}: ${metric}`)
        .join(""),
    )
    .filter((point) => point.length > 0);

  // Preference vs market: honest three-way read against the dominant band.
  const overall = bandSummary(dominantBands.map((e) => e.band));
  const { minSalary, maxSalary } = store.preferences;
  let preferenceVsMarket: SalaryCompAnalysis["preferenceVsMarket"] = "unknown";
  if (overall && minSalary !== null) {
    const ceiling = maxSalary ?? minSalary;
    preferenceVsMarket =
      ceiling < overall.min
        ? "below"
        : minSalary > overall.max
          ? "above"
          : "within";
  }

  return {
    postingsAnalyzed: dominantBands.length,
    postingsSkippedNoSalary: skipped + convertedSkipped,
    currency: dominantCurrency,
    overall,
    byRole,
    leveragePoints,
    preferenceVsMarket,
  };
};
