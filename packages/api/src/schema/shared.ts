import * as z from "zod";

import { sortSchema } from "@workspace/shared/schema";

export const multiValueQuerySchema = <T extends z.ZodType>(value: T) =>
  z.union([value.transform((val) => [val]), z.array(value)]);

export const sortQuerySchema = z.string().transform((val, ctx) => {
  // Malformed JSON or escapes must be a 422, not an uncaught 500.
  try {
    return z.array(sortSchema).parse(JSON.parse(decodeURIComponent(val)));
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid sort" });
    return z.NEVER;
  }
});

export const rangeQuerySchema = z.tuple([z.coerce.number(), z.coerce.number()]);

export const booleanQuerySchema = z.union([
  z.boolean(),
  z.enum(["true", "false"]).transform((value) => value === "true"),
]);
