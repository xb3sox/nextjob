/**
 * Whether NextJob data lives in PostgreSQL (`DATABASE_URL` set).
 *
 * The in-memory store is a test fixture only: without `DATABASE_URL` it is
 * allowed under the test runner (`NODE_ENV=test`, which Vitest sets) and
 * refused everywhere else, so a deploy with a missing or unloaded
 * `DATABASE_URL` fails loudly instead of silently keeping each user's data in
 * one process (#514).
 */
export const isDurableMode = (): boolean => {
  if (process.env.DATABASE_URL) {
    return true;
  }
  if (process.env.NODE_ENV === "test") {
    return false;
  }
  throw new Error(
    "DATABASE_URL is required: the in-memory NextJob store is for tests only.",
  );
};
