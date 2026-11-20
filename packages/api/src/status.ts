import { Hono } from "hono";

import { enforceAdmin, enforceAuth } from "./middleware";
import { monitor } from "./monitor";

/**
 * Request metrics, latencies and database health: for operators only. The
 * request-recording middleware stays global in `index.ts`; only reading the
 * results needs an admin session.
 */
export const statusRouter = new Hono()
  .use(enforceAuth)
  .use(enforceAdmin)
  .route("/", monitor.routes);
