import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Whether the webhook's `Authorization` header equals the configured
 * secret. Compares SHA-256 digests in constant time, so neither the
 * content nor the length of the secret leaks through response timing. An
 * empty or missing secret never authorizes anything.
 */
export const isAuthorizedWebhook = (
  authorization: string | null,
  secret: string | undefined,
): boolean => {
  if (!secret || authorization === null) {
    return false;
  }
  return timingSafeEqual(digest(authorization), digest(secret));
};

const digest = (value: string) => createHash("sha256").update(value).digest();
