import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { hydrateWorkspaceFromPostgres } from "./db-persistence";
import {
  createFreshUserStore,
  getActiveWorkspaceScope,
  getProcessUserStore,
  runInWorkspaceScope,
} from "./store";

import type { UserCareerStore } from "./store";

/**
 * Loads the workspace `userId` should see right now.
 *
 * Durable mode (`DATABASE_URL` set): a fresh store hydrated from PostgreSQL,
 * so the caller reads what is persisted, never what one process cached
 * earlier. Fails closed with 503 when hydration fails, instead of serving an
 * empty or stale workspace.
 *
 * In-memory mode (no `DATABASE_URL`: tests, offline dev): the process store,
 * which is the only copy of the data there.
 */
export const loadWorkspaceStore = async (
  userId: string,
): Promise<UserCareerStore> => {
  if (!process.env.DATABASE_URL) {
    return getProcessUserStore(userId);
  }

  const store = createFreshUserStore(userId);
  await runInWorkspaceScope({ userId, store }, () =>
    hydrateWorkspaceFromPostgres(userId),
  );
  if (!store.postgresHydrated) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "error.persistenceUnavailable",
      message:
        "Your workspace could not be loaded. Please try again in a moment.",
    });
  }
  return store;
};

/**
 * Runs `fn` with a request-scoped workspace for `userId`: every
 * `getUserStore(userId)` call inside `fn` returns the store loaded by
 * `loadWorkspaceStore`. Nested calls for the same user reuse the active scope
 * instead of hydrating again.
 */
export const runWithWorkspace = async <T>(
  userId: string,
  fn: () => Promise<T>,
): Promise<T> => {
  const active = getActiveWorkspaceScope();
  if (active?.userId === userId) {
    return fn();
  }
  const store = await loadWorkspaceStore(userId);
  return runInWorkspaceScope({ userId, store }, fn);
};
