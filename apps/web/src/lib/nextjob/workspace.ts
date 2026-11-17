import { cache } from "react";

import {
  loadWorkspaceStore,
  runInWorkspaceScope,
} from "@workspace/api/nextjob";

/**
 * One hydrated NextJob workspace per user per server render: the dashboard
 * layout and the page share it instead of each loading it from PostgreSQL.
 * For reads only; mutations go through the API, which loads its own scope.
 */
const loadRequestWorkspace = cache((userId: string) =>
  loadWorkspaceStore(userId),
);

/** Runs NextJob service reads for `userId` against this render's workspace. */
export const withRequestWorkspace = async <T>(
  userId: string,
  read: () => T,
): Promise<T> => {
  const store = await loadRequestWorkspace(userId);
  return runInWorkspaceScope({ userId, store }, read);
};
