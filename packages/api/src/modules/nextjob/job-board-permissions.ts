import { z } from "zod";

import { logger } from "@workspace/shared/logger";

import type { RawJobListing } from "./store";

const boardSchema = z.object({
  provider: z.enum(["greenhouse", "lever", "ashby"]),
  board: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  company: z.string().trim().min(1),
  // Operator's reference to the employer's grant for cards, links and alerts.
  permission: z.string().trim().min(1),
});

export type PublicJobBoard = z.infer<typeof boardSchema>;
export const boardKey = (board: PublicJobBoard) =>
  `${board.provider}:${board.board.toLowerCase()}`;

export function configuredJobBoards(): PublicJobBoard[] {
  const input = process.env.NEXTJOB_PUBLIC_JOB_BOARDS;
  if (!input) return [];
  try {
    const boards = z.array(boardSchema).max(200).parse(JSON.parse(input));
    return [
      ...new Map(boards.map((board) => [boardKey(board), board])).values(),
    ];
  } catch {
    // A configuration error disables these feeds while private workspaces and
    // saved history stay available. Never log the supplied permission records.
    logger.warn("Public job board configuration is invalid; imports disabled");
    return [];
  }
}

const legacySources = {
  greenhouse: /^Greenhouse Public Board \(([^)]+)\)$/,
  lever: /^Lever Public Feed \(([^)]+)\)$/,
} as const;

/** Only rows identified by the old connector, never privately captured history. */
export function importedBoardKey(job: RawJobListing): string | undefined {
  if (job.capturedByUserId) return;
  if (job.feedBoard) return job.feedBoard;
  for (const [provider, pattern] of Object.entries(legacySources)) {
    const slug = pattern.exec(job.sourceName)?.[1];
    if (
      slug &&
      job.id ===
        `job-${provider}-live-${job.externalId.slice(provider.length + 1)}` &&
      job.externalId.startsWith(`${provider}-`)
    )
      return `${provider}:${slug.toLowerCase()}`;
  }
  if (
    job.sourceName === "Remotive Public API" &&
    job.externalId.startsWith("remotive-") &&
    job.id === `job-remotive-live-${job.externalId.slice(9)}`
  )
    return "remotive";
}
