import { createHash } from "node:crypto";

/**
 * SHA-256 of the sample `BETTER_AUTH_SECRET` values committed in the
 * `.env.example` files. Anyone can read those, so a deployment using one
 * signs sessions with a public key. Stored as hashes so no secret-shaped
 * string sits in the code.
 */
const SAMPLE_SECRET_HASHES: ReadonlySet<string> = new Set([
  "cc452cc3cd51d96cc19a5b35b47608bb7255922c84c346a31a78fda15d124434",
]);

/** Shortest secret accepted in production (Better Auth recommends 32+). */
export const MIN_PRODUCTION_SECRET_LENGTH = 32;

/**
 * Why `secret` must not sign sessions in production, or `null` when it is
 * fine. Outside production any value is allowed, so local setups work from
 * the example file.
 */
export const productionSecretProblem = (
  secret: string,
  nodeEnv: string | undefined,
): string | null => {
  if (nodeEnv !== "production") {
    return null;
  }
  if (secret.length < MIN_PRODUCTION_SECRET_LENGTH) {
    return `BETTER_AUTH_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`;
  }
  const hash = createHash("sha256").update(secret).digest("hex");
  if (SAMPLE_SECRET_HASHES.has(hash)) {
    return "BETTER_AUTH_SECRET is the public sample from .env.example. Generate a new one (openssl rand -base64 32).";
  }
  return null;
};

/** Refuses to start in production with an unusable auth secret. */
export const assertUsableAuthSecret = (
  secret: string,
  nodeEnv: string | undefined,
): void => {
  const problem = productionSecretProblem(secret, nodeEnv);
  if (problem) {
    throw new Error(problem);
  }
};
