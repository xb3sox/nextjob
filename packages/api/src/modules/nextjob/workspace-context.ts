import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  hydrateWorkspaceFromPostgres,
  isWorkspaceConflict,
  requireDurableSync,
} from "./db-persistence";
import { getCandidateConsent } from "./privacy-service";
import {
  createEmptyWorkspaceStore,
  createFreshUserStore,
  getActiveWorkspaceScope,
  getProcessUserStore,
  runInWorkspaceScope,
  WORKSPACE_SLICES,
} from "./store";

import type { HydrateWorkspaceOptions } from "./db-persistence";
import type { UserCareerStore } from "./store";

/**
 * Loads the workspace `userId` should see right now.
 *
 * Durable mode (`DATABASE_URL` set): a fresh store hydrated from PostgreSQL,
 * so the caller reads what is persisted, never what one process cached
 * earlier. Fails closed with 503 when hydration fails, instead of serving an
 * empty or stale workspace, and with 401 when PostgreSQL has no user row:
 * the account was deleted, possibly on another instance.
 *
 * In-memory mode (no `DATABASE_URL`: tests, offline dev): the process store,
 * which is the only copy of the data there.
 *
 * `options.slices` loads only part of the workspace for a read; such a store
 * cannot be persisted (see `isPartialWorkspace`).
 */
export const loadWorkspaceStore = async (
  userId: string,
  options: HydrateWorkspaceOptions = {},
): Promise<UserCareerStore> => {
  if (!process.env.DATABASE_URL) {
    return getProcessUserStore(userId);
  }

  const store = createFreshUserStore(userId);
  await runInWorkspaceScope({ userId, store }, () =>
    hydrateWorkspaceFromPostgres(userId, options),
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
/**
 * The workspace to render for `userId`, or an empty one while they have not
 * consented to data processing: their stored data is not even loaded until
 * they do (#326). For server-rendered pages; API routes refuse instead.
 */
export const loadConsentedWorkspaceStore = async (
  userId: string,
): Promise<UserCareerStore> => {
  const consent = await getCandidateConsent(userId);
  return consent.dataProcessingConsent
    ? loadWorkspaceStore(userId)
    : createEmptyWorkspaceStore(userId);
};

export interface RunWithWorkspaceOptions extends HydrateWorkspaceOptions {
  isAnonymous?: boolean;
}

export const runWithWorkspace = async <T>(
  userId: string,
  fn: () => Promise<T>,
  { isAnonymous = false, ...hydrateOptions }: RunWithWorkspaceOptions = {},
): Promise<T> => {
  const active = getActiveWorkspaceScope();
  if (active?.userId === userId) {
    // A nested caller reuses the request's workspace. If that workspace holds
    // only some slices, it must hold every slice the caller asked for (all,
    // when it asked for none), or the caller would read missing data as empty.
    const loaded = active.store.hydratedSlices;
    const wanted = hydrateOptions.slices ?? WORKSPACE_SLICES;
    if (loaded && wanted.some((slice) => !loaded.has(slice))) {
      throw new Error(
        "A nested workspace read needs slices the request did not load; declare them on the route.",
      );
    }
    return fn();
  }
  const store = await loadWorkspaceStore(userId, hydrateOptions);
  return runInWorkspaceScope({ userId, store, isAnonymous }, fn);
};

export interface CommitWorkspaceChangeOptions {
  /**
   * Re-apply `mutate` once on a freshly hydrated workspace when another
   * writer persisted first. Turn it off for mutations that call an LLM or
   * another paid service, so a conflict never bills the model twice; those
   * surface the 409 instead.
   */
  retryOnConflict?: boolean;
}

/**
 * Applies `mutate` to the request's workspace and persists it under the
 * optimistic version guard (see `syncUserWorkspaceWithPostgres`). When
 * another request persisted this workspace after it was hydrated, the scope
 * is re-hydrated and `mutate` re-applied once; a second conflict, or a
 * conflict with `retryOnConflict: false`, is the 409 from
 * `requireDurableSync`.
 */
export const commitWorkspaceChange = async <T>(
  userId: string,
  mutate: () => T | Promise<T>,
  { retryOnConflict = true }: CommitWorkspaceChangeOptions = {},
): Promise<T> => {
  const first = await mutate();
  try {
    await requireDurableSync(userId);
    return first;
  } catch (error) {
    const scope = getActiveWorkspaceScope();
    if (
      !retryOnConflict ||
      !isWorkspaceConflict(error) ||
      scope?.userId !== userId
    ) {
      throw error;
    }
    // Drop this request's stale copy; apply the change to what is
    // persisted now.
    scope.store = await loadWorkspaceStore(userId);
    scope.consent = undefined;
  }

  const second = await mutate();
  await requireDurableSync(userId);
  return second;
};
