import { createHash, timingSafeEqual } from "node:crypto";

import {
  backfillLegacyWebhookMatchKeys,
  purgeExpiredSharedCounters,
  repairLegacyJobBoardFacts,
  runDailyDigest,
  runJobBoardRefresh,
} from "@workspace/api/nextjob";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";

import envConfig from "../../../../../env.config";

/**
 * Digest tick, run every hour by the `digest` schedule in vercel.json.
 * Bearer-guarded by CRON_SECRET. Each run sends the digest to the
 * candidates who are due (at most one a day each) to their phones outside
 * quiet hours, so every time zone gets it in its own daytime.
 */
export async function GET(request: Request) {
  const { CRON_SECRET } = envConfig;
  // Not configured -> the route is disabled, not open.
  if (!CRON_SECRET) {
    return Response.json(
      {
        code: "error.cronNotConfigured",
        message: "Daily digest cron is not configured (missing CRON_SECRET).",
      },
      { status: HttpStatusCode.SERVICE_UNAVAILABLE },
    );
  }
  const authorization = request.headers.get("authorization");
  const expected = createHash("sha256")
    .update(`Bearer ${CRON_SECRET}`)
    .digest();
  const authorized =
    authorization !== null &&
    timingSafeEqual(
      createHash("sha256").update(authorization).digest(),
      expected,
    );
  if (!authorized) {
    return Response.json(
      {
        code: "error.unauthorized",
        message: "Invalid cron credentials.",
      },
      { status: HttpStatusCode.UNAUTHORIZED },
    );
  }

  let boardRefresh: Awaited<ReturnType<typeof runJobBoardRefresh>> | null =
    null;
  try {
    await repairLegacyJobBoardFacts();
    boardRefresh = await runJobBoardRefresh();
  } catch (error) {
    logger.error("Public job board refresh unavailable", { error });
  }
  const result = await runDailyDigest();

  // Housekeeping, bounded per run: keys application rows written before the
  // webhook match keys existed, so webhook lookups take the exact keyed path.
  let webhookKeyBackfill: { scanned: number; updated: number } | null = null;
  try {
    webhookKeyBackfill = await backfillLegacyWebhookMatchKeys();
  } catch (error) {
    logger.error("Webhook match key backfill failed", { error });
  }

  // Rate-limit windows that ended more than two days ago.
  let purgedCounterWindows: number | null = null;
  try {
    purgedCounterWindows = await purgeExpiredSharedCounters();
  } catch (error) {
    logger.error("Rate limit counter purge failed", { error });
  }

  return Response.json({
    ok: true,
    ...result,
    boardRefresh,
    webhookKeyBackfill,
    purgedCounterWindows,
  });
}
