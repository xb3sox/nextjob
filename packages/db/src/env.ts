import { defineEnv } from "envin";
import * as z from "zod";

import { envConfig } from "@workspace/shared/constants";

import type { Preset } from "envin/types";

export const preset = {
  id: "db",
  server: {
    DATABASE_URL: z.url(),
    /**
     * "false" behind a pooler in transaction mode without prepared-statement
     * support (PgBouncer before 1.21, Supabase's port 6543): such a pooler
     * hands each transaction a different server connection, where a
     * statement prepared on another one does not exist.
     */
    DATABASE_PREPARED_STATEMENTS: z
      .enum(["true", "false"])
      .optional()
      .default("true"),
  },
} as const satisfies Preset;

export const env = defineEnv({
  ...envConfig,
  ...preset,
});
