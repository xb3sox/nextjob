import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "./env";
import * as schema from "./schema";

const client = postgres(env.DATABASE_URL, {
  prepare: env.DATABASE_PREPARED_STATEMENTS === "true",
});
export const db = drizzle({ client, schema, casing: "snake_case" });
