import { reset } from "drizzle-seed";

import { logger } from "@workspace/shared/logger";

import * as schema from "../schema";
import { db } from "../server";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// Truncates every table, so refuse anything that is not a local database.
const assertSafeTarget = () => {
  if (process.env.ALLOW_DESTRUCTIVE === "1") return;
  const host = process.env.DATABASE_URL
    ? new URL(process.env.DATABASE_URL).hostname
    : "";
  if (process.env.NODE_ENV === "production" || !LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to reset database host "${host}". Set ALLOW_DESTRUCTIVE=1 to override.`,
    );
  }
};

async function main() {
  assertSafeTarget();
  await reset(db, schema);

  logger.info("Database reset successfully!");
  process.exit(0);
}

main().catch((error) => {
  logger.error(error);
  process.exit(1);
});
