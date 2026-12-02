import { z } from "zod";

import { boardKey } from "./job-board-permissions";
import {
  decodePostingHtmlEntities,
  inspectJobPostingForInjection,
} from "./posting-guard";
import { computeSha256 } from "./store";

import type { PublicJobBoard } from "./job-board-permissions";
import type { RawJobListing } from "./store";

const providerNames = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
} as const;
// The listing salary filter compares annual bands. Hourly or ambiguous ranges
// remain in the employer's description / original posting.
const leverAnnualSalary = z
  .object({
    interval: z.literal("per-year-salary"),
    min: z.int().nonnegative().max(2147483647),
    max: z.int().nonnegative().max(2147483647),
    currency: z.string().regex(/^[A-Z]{3}$/),
  })
  .refine((range) => range.min <= range.max);
const record = z.record(z.string(), z.unknown());
const string = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const object = (value: unknown) => record.safeParse(value).data ?? {};
const text = (value: unknown) =>
  decodePostingHtmlEntities(string(value))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const httpsUrl = (value: unknown) => {
  try {
    const url = new URL(string(value));
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
};
const date = (value: unknown) => {
  if (!(typeof value === "number" || typeof value === "string") || value === "")
    return null;
  const result = new Date(value);
  return Number.isFinite(result.valueOf()) ? result.toISOString() : null;
};

/** A location explicitly required of candidates takes precedence over an
 * advertising label such as “Worldwide”. Never infer visa eligibility from it. */
function sourceLocation(label: string, description: string): string {
  const required =
    /\b(?:candidates?|applicants?|you) must (?:currently )?(?:be (?:based|located)|reside|live) in (?:the )?([\p{L}][\p{L} -]{1,65}?)(?=[.!;\n]|$)/iu
      .exec(description)?.[1]
      ?.trim();
  if (!required) return label;
  if (/\b(?:or|and|except|excluding)\b/i.test(required))
    return `${label} (${required})`.trim();
  return label ? `${label} (${required} only)` : `${required} only`;
}

function workMode(value: unknown): RawJobListing["workMode"] {
  const label = string(value).toLowerCase();
  if (/\b(no|not|except)\s+remote\b/.test(label)) return "any";
  if (/\bhybrid\b/.test(label)) return "hybrid";
  if (/\bremote\b/.test(label)) return "remote";
  if (/\bon[ -]?site\b/.test(label)) return "on-site";
  return "any";
}

const normalizeLocation = (value: string) =>
  value
    .toLowerCase()
    .replace(/\b(united states(?: of america)?|u\.?s\.?a?\.?)\b/g, "us")
    .replace(/\b(united kingdom|uk)\b/g, "gb")
    .replace(/\b(united arab emirates|uae)\b/g, "ae")
    .replace(/\b(saudi arabia|ksa)\b/g, "sa")
    .replace(/\s+/g, " ")
    .trim();

/** Compare residence with the employer's location text, never with visa status.
 * A narrow restriction takes precedence over a generic “worldwide” label. */
export function matchBoardLocation(
  location: string,
  residence: string,
): boolean | null {
  if (!location.trim() || !residence.trim()) return null;
  const label = normalizeLocation(location);
  if (/^(remote\s*[-(:]?\s*)?(worldwide|global|anywhere)\)?$/.test(label))
    return true;
  // Unsupported combinations, exclusions or regions require human verification.
  if (/\b(except|excluding|outside|not|or)\b/.test(label)) return null;
  const restricted = /(?:^|[(:;–-])\s*([\p{L} ]+?)\s+only\s*\)?$/u.exec(
    label,
  )?.[1];
  const place = (
    restricted ??
    label.replace(/^remote\s*[-–:(]?\s*(?:in\s+)?/, "").replace(/\)$/, "")
  ).trim();
  if (!place || /\b(remote|worldwide|global|anywhere)\b/.test(place))
    return null;
  const places = new Set(
    place
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  );
  const home = normalizeLocation(residence)
    .split(/[,/]/)
    .map((part) => part.trim());
  if (home.some((part) => places.has(part))) return true;
  // City labels are not residency requirements. Reject only explicit restrictions.
  return restricted ? false : null;
}

export interface BoardVisit {
  listings: RawJobListing[];
  closedIds: string[];
  unlistedIds: string[];
}

function postingUrl(board: PublicJobBoard, id?: string) {
  const slug = encodeURIComponent(board.board);
  const suffix = id ? `/${encodeURIComponent(id)}` : "";
  switch (board.provider) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs${suffix}?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${slug}${suffix}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
  }
}

export function parseBoard(
  board: PublicJobBoard,
  payload: unknown,
  verifiedAt: string,
): BoardVisit {
  const rows = z
    .array(z.unknown())
    .parse(board.provider === "lever" ? payload : object(payload).jobs);
  const result: BoardVisit = { listings: [], closedIds: [], unlistedIds: [] };
  for (const row of rows) {
    const item = object(row);
    const categories = object(item.categories);
    const sourceUrl = httpsUrl(
      item.absolute_url ?? item.hostedUrl ?? item.jobUrl,
    );
    const providerId =
      typeof item.id === "number" ? String(item.id) : string(item.id);
    // Ashby's documented response can omit id. Its canonical hosted job URL
    // ends in the same UUID and can carry changing attribution parameters.
    const canonical = sourceUrl.replace(/[?#].*$/, "");
    const fallbackId =
      board.provider === "ashby" && canonical
        ? (/\/([\da-f-]{36})\/?$/i.exec(canonical)?.[1] ??
          computeSha256(canonical).slice(0, 32))
        : "";
    const key = providerId || fallbackId;
    if (!key) continue;
    const id = `job-${board.provider}-live-${key}`;
    if (board.provider === "ashby" && item.isListed === false) {
      result.unlistedIds.push(id);
      continue;
    }
    if (board.provider === "ashby" && item.isListed !== true) continue;
    const title = string(item.title ?? item.text);
    if (!title || !sourceUrl) continue;
    const locationLabel = string(
      board.provider === "greenhouse"
        ? object(item.location).name
        : board.provider === "lever"
          ? categories.location
          : item.location,
    );
    const mode = workMode(
      item.workplaceType ?? (item.isRemote === true ? "remote" : locationLabel),
    );
    const description = text(
      item.descriptionPlain ??
        item.descriptionPlainText ??
        item.content ??
        item.descriptionHtml,
    );
    const location = sourceLocation(locationLabel, description);
    const employment = string(item.employmentType ?? categories.commitment)
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .toLowerCase()
      .replace(/[ _]+/g, "-");
    const salary =
      board.provider === "lever"
        ? leverAnnualSalary.safeParse(item.salaryRange).data
        : undefined;
    const original = string(
      item.content ??
        item.descriptionHtml ??
        item.description ??
        item.descriptionPlain ??
        item.descriptionPlainText,
    );
    const postingFlags = inspectJobPostingForInjection({
      title,
      text: original,
      sourceUrl,
    }).flags;
    result.listings.push({
      id,
      externalId: `${board.provider}-${key}`,
      sourceName: `${board.company} via ${providerNames[board.provider]}`,
      sourceUrl,
      title,
      company: board.company,
      location,
      workMode: mode,
      employmentType: employment || "unknown",
      seniorityLevel: null,
      salaryMin: salary?.min ?? null,
      salaryMax: salary?.max ?? null,
      salaryCurrency: salary?.currency ?? null,
      description: description.slice(0, 2000),
      requiredSkills: [],
      preferredSkills: [],
      requiredExperienceYears: null,
      requiredEducation: null,
      sponsorshipAvailable: null,
      // An office address or a remote label is not a work authorization policy.
      allowedCountries: [],
      status: "active",
      postedAt: date(
        item.first_published ?? item.createdAt ?? item.publishedAt,
      ),
      postingFlags,
      feedBoard: boardKey(board),
      lastVerifiedAt: verifiedAt,
    });
  }
  return result;
}

const request = (url: string) =>
  fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });

export async function visitBoard(
  board: PublicJobBoard,
  previous: RawJobListing[],
  verifiedAt: string,
): Promise<BoardVisit> {
  const response = await request(postingUrl(board));
  if (!response.ok)
    throw new Error(`Board feed returned HTTP ${response.status}`);
  const result = parseBoard(board, await response.json(), verifiedAt);

  // Missing from a page is never a closure. Only a successful board read AND
  // an individual posting's 404/410 can retire it. Network errors leave it alone.
  const seen = new Set([
    ...result.listings.map((job) => job.id),
    ...result.unlistedIds,
  ]);
  const missing = previous
    .filter((job) => job.status !== "expired" && !seen.has(job.id))
    .sort(
      (a, b) =>
        (a.lastVerifiedAt ?? "").localeCompare(b.lastVerifiedAt ?? "") ||
        a.id.localeCompare(b.id),
    );
  // Rotate probes each UTC day. Unreachable detail pages must not starve the
  // rest of a large board after its first page disappears.
  const probesPerVisit = 8;
  const offset =
    missing.length > probesPerVisit
      ? (Math.floor(Date.parse(verifiedAt) / 86400000) * probesPerVisit) %
        missing.length
      : 0;
  const probes = [...missing.slice(offset), ...missing.slice(0, offset)].slice(
    0,
    probesPerVisit,
  );
  await Promise.all(
    probes.map(async (job) => {
      try {
        let url: string;
        if (board.provider === "ashby") {
          const direct = new URL(job.sourceUrl);
          if (
            direct.origin !== "https://jobs.ashbyhq.com" ||
            direct.pathname.split("/")[1]?.toLowerCase() !==
              board.board.toLowerCase()
          )
            return;
          url = direct.href;
        } else {
          url = postingUrl(
            board,
            job.externalId.slice(board.provider.length + 1),
          );
        }
        const response = await request(url);
        if (response.status === 404 || response.status === 410)
          result.closedIds.push(job.id);
        else if (response.ok && board.provider !== "ashby") {
          const detail: unknown = await response.json();
          const verified = parseBoard(
            board,
            board.provider === "lever" ? [detail] : { jobs: [detail] },
            verifiedAt,
          );
          result.listings.push(
            ...verified.listings.filter((listing) => listing.id === job.id),
          );
        }
      } catch {
        /* Keep the last successful verification. */
      }
    }),
  );
  return result;
}
