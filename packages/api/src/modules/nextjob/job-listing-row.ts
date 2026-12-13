import { importedBoardKey } from "./job-board-permissions";
import { computeJobFingerprint, computeJobSearchKey } from "./store";

import type { RawJobListing } from "./store";
import type { jobListing } from "@workspace/db/schema";

export function toJobListingRow(job: RawJobListing) {
  return {
    id: job.id,
    sourceName: job.sourceName,
    externalId: job.externalId,
    fingerprint: computeJobFingerprint(job.company, job.title, job.location),
    title: job.title,
    companyName: job.company,
    locationCountry: job.location,
    remote: job.workMode === "remote",
    workMode: job.workMode,
    seniorityLevel: job.seniorityLevel,
    employmentType: job.employmentType,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    salaryCurrency: job.salaryCurrency,
    description: job.description,
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    minimumYearsExperience: job.requiredExperienceYears,
    minimumDegree: job.requiredEducation,
    visaSponsorship: job.sponsorshipAvailable,
    allowedCountries: job.allowedCountries,
    sourceUrl: job.sourceUrl,
    status: job.status,
    capturedByUserId: job.capturedByUserId ?? null,
    postedAt: job.postedAt ? new Date(job.postedAt) : null,
    feedBoard: job.feedBoard ?? null,
    lastVerifiedAt: job.lastVerifiedAt ? new Date(job.lastVerifiedAt) : null,
    postingFlags: job.postingFlags ?? null,
    searchKey: computeJobSearchKey(job),
  };
}

const legacy = {
  remotive: [
    ["TypeScript", "React", "Node.js"],
    ["Next.js", "PostgreSQL"],
  ],
  greenhouse: [
    ["TypeScript", "Next.js", "React"],
    ["Distributed Systems", "PostgreSQL"],
  ],
  lever: [
    ["TypeScript", "React", "PostgreSQL"],
    ["Docker", "Cloud Architecture"],
  ],
} as const;
export const legacySkills = Object.values(legacy);

export function toRawJobListing(
  j: typeof jobListing.$inferSelect,
): RawJobListing {
  const job: RawJobListing = {
    id: j.id,
    externalId: j.externalId ?? j.id,
    sourceName: j.sourceName,
    sourceUrl: j.sourceUrl,
    title: j.title,
    company: j.companyName,
    location: j.locationCountry,
    workMode: j.workMode ?? "any",
    employmentType: j.employmentType ?? "unknown",
    seniorityLevel: j.seniorityLevel ?? null,
    salaryMin: j.salaryMin,
    salaryMax: j.salaryMax,
    salaryCurrency: j.salaryCurrency,
    description: j.description,
    requiredSkills: j.requiredSkills,
    preferredSkills: j.preferredSkills,
    requiredExperienceYears: j.minimumYearsExperience,
    requiredEducation: j.minimumDegree,
    sponsorshipAvailable: j.visaSponsorship,
    allowedCountries: j.allowedCountries ?? [],
    status:
      j.status === "expired" || j.status === "unlisted" ? j.status : "active",
    postedAt: j.postedAt?.toISOString() ?? null,
    capturedByUserId: j.capturedByUserId,
    ...(j.feedBoard && { feedBoard: j.feedBoard }),
    ...(j.feedBoard &&
      j.lastVerifiedAt && { firstSeenAt: j.createdAt.toISOString() }),
    ...(j.lastVerifiedAt && { lastVerifiedAt: j.lastVerifiedAt.toISOString() }),
    ...(j.postingFlags && { postingFlags: j.postingFlags }),
  };
  // Unverified legacy imports were emitted with provider-specific, identical
  // five-skill templates. Require the exact signature before removing its facts.
  const key = importedBoardKey(job);
  if (!key || job.feedBoard) return job;
  const provider = key.split(":")[0];
  if (
    !(
      provider === "remotive" ||
      provider === "greenhouse" ||
      provider === "lever"
    )
  )
    return job;
  if (
    JSON.stringify([job.requiredSkills, job.preferredSkills]) !==
    JSON.stringify(legacy[provider])
  )
    return job;
  return {
    ...job,
    feedBoard: key,
    requiredSkills: [],
    preferredSkills: [],
    requiredExperienceYears:
      job.requiredExperienceYears === 4 ? null : job.requiredExperienceYears,
    sponsorshipAvailable:
      job.sponsorshipAvailable === true ? null : job.sponsorshipAvailable,
    seniorityLevel:
      job.seniorityLevel?.toLowerCase() === "senior"
        ? null
        : job.seniorityLevel,
    employmentType:
      job.employmentType === "full-time" ? "unknown" : job.employmentType,
    workMode: job.workMode === "hybrid" ? "any" : job.workMode,
    allowedCountries:
      job.allowedCountries.join() === "Global" ? [] : job.allowedCountries,
    salaryCurrency:
      job.salaryMin === null && job.salaryMax === null
        ? null
        : job.salaryCurrency,
    // Old sync substituted updated_at/now and the old writer used its insert time.
    postedAt: null,
  };
}
