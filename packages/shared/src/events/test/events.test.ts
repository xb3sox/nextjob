import { describe, expect, it, vi } from "vitest";

import { emitUserDeleted, onUserDeleted } from "..";

describe("user-deleted signal", () => {
  it("reaches every listener until it unsubscribes", async () => {
    const listener = vi.fn<(userId: string) => void>();
    const unsubscribe = onUserDeleted(listener);

    await emitUserDeleted("user-1");
    unsubscribe();
    await emitUserDeleted("user-2");

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith("user-1");
  });

  it("keeps notifying after a listener fails", async () => {
    const failing = onUserDeleted(() => {
      throw new Error("listener failed");
    });
    const listener = vi.fn<(userId: string) => void>();
    const working = onUserDeleted(listener);

    await expect(emitUserDeleted("user-3")).resolves.toBeUndefined();
    expect(listener).toHaveBeenCalledWith("user-3");

    failing();
    working();
  });
});
