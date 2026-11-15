import { timingSafeEqual } from "node:crypto";

import { runDailyDigest } from "@workspace/api/nextjob";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import envConfig from "../../../../../env.config";

/**
 * Daily digest tick (Vercel cron, see vercel.json). Bearer-guarded by
 * CRON_SECRET; runs the push-channel digest for every materialized user.
 */
export async function GET(request: Request) {
  const { CRON_SECRET } = envConfig;
  // Not configured -> the route is disabled, not open.
  if (!CRON_SECRET) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.cronNotConfigured",
      message: "Daily digest cron is not configured (missing CRON_SECRET).",
    });
  }
  const authorization = request.headers.get("authorization");
  const expected = `Bearer ${CRON_SECRET}`;
  const authorized =
    authorization !== null &&
    authorization.length === expected.length &&
    timingSafeEqual(Buffer.from(authorization), Buffer.from(expected));
  if (!authorized) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
      message: "Invalid cron credentials.",
    });
  }

  const result = await runDailyDigest();
  return Response.json({ ok: true, ...result });
}
