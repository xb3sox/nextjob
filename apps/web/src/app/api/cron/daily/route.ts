import { createHash, timingSafeEqual } from "node:crypto";

import {
  backfillLegacyWebhookMatchKeys,
  purgeExpiredSharedCounters,
  runDailyDigest,
} from "@workspace/api/nextjob";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";

import envConfig from "../../../../../env.config";

/**
 * Daily digest tick (Vercel cron, see vercel.json). Bearer-guarded by
 * CRON_SECRET; runs the push-channel digest for every materialized user.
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
    webhookKeyBackfill,
    purgedCounterWindows,
  });
}
