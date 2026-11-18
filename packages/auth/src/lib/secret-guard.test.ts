import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  assertUsableAuthSecret,
  MIN_PRODUCTION_SECRET_LENGTH,
  productionSecretProblem,
} from "./secret-guard";

const STRONG_SECRET = "k".repeat(MIN_PRODUCTION_SECRET_LENGTH);

/** The sample secret anyone can read in the committed example file. */
const readPublishedSample = (): string => {
  const example = readFileSync(
    fileURLToPath(
      new URL("../../../../apps/web/.env.example", import.meta.url),
    ),
    "utf8",
  );
  const match = /^BETTER_AUTH_SECRET="?([^"\r\n]*)"?\r?$/mu.exec(example);
  return match?.[1] ?? "";
};

describe("auth secret guard", () => {
  it("allows any secret outside production", () => {
    expect(productionSecretProblem("short", "development")).toBeNull();
    expect(productionSecretProblem("short", "test")).toBeNull();
    expect(productionSecretProblem("short", undefined)).toBeNull();
  });

  it("refuses a short secret in production", () => {
    expect(productionSecretProblem("too-short", "production")).toMatch(
      /at least 32 characters/,
    );
    expect(() => assertUsableAuthSecret("too-short", "production")).toThrow(
      /at least 32 characters/,
    );
  });

  it("accepts a long, unpublished secret in production", () => {
    expect(productionSecretProblem(STRONG_SECRET, "production")).toBeNull();
    expect(() =>
      assertUsableAuthSecret(STRONG_SECRET, "production"),
    ).not.toThrow();
  });

  it("refuses the sample secret published in .env.example", () => {
    const sample = readPublishedSample();
    expect(sample.length).toBeGreaterThanOrEqual(MIN_PRODUCTION_SECRET_LENGTH);
    expect(productionSecretProblem(sample, "production")).toMatch(
      /public sample/,
    );
  });
});
