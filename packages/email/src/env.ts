import { defineEnv } from "envin";
import * as z from "zod";

import { envConfig } from "@workspace/shared/constants";
import { ThemeColor } from "@workspace/ui";

import { preset as providerPreset } from "./providers/env";

import type { Preset } from "envin/types";

export const preset = {
  id: "email",
  server: {
    PRODUCT_NAME: z.string().optional(),
    /** Sender's postal address shown in every email footer (owner supplies). */
    EMAIL_POSTAL_ADDRESS: z.string().trim().optional(),

    EMAIL_THEME: z.enum(ThemeColor).optional().default(ThemeColor.PIPELINE),
  },
  extends: [providerPreset],
} as const satisfies Preset;

export const env = defineEnv({
  ...envConfig,
  ...preset,
});
