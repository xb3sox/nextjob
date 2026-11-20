import { logger } from "../logger";

/**
 * In-process signal that an account was deleted. Auth emits it after the
 * user row is gone; feature packages that keep per-user state in process
 * memory subscribe and drop it. It reaches only the process that handled
 * the deletion: anything shared across instances must live in the
 * database, where the user row's cascade already removes it.
 */
export type UserDeletedListener = (userId: string) => void | Promise<void>;

const globalForEvents = globalThis as typeof globalThis & {
  __workspaceUserDeletedListeners?: Set<UserDeletedListener>;
};

// On globalThis: a bundler may load this module more than once per process,
// and every copy must see the same listeners.
const getListeners = (): Set<UserDeletedListener> => {
  globalForEvents.__workspaceUserDeletedListeners ??= new Set();
  return globalForEvents.__workspaceUserDeletedListeners;
};

/** Subscribes `listener`; returns a function that unsubscribes it. */
export const onUserDeleted = (listener: UserDeletedListener): (() => void) => {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Notifies every listener. A failing listener is logged and does not stop
 * the others or the deletion that already happened.
 */
export const emitUserDeleted = async (userId: string): Promise<void> => {
  for (const listener of getListeners()) {
    try {
      await listener(userId);
    } catch (error) {
      logger.error("A user-deleted listener failed", { userId, error });
    }
  }
};
