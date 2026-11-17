import { describe, expect, it, vi } from "vitest";

vi.mock("@workspace/billing/server", () => ({
  getCustomersWithPurchasesByReferenceId: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
}));
vi.mock("@workspace/db/server", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => [] }) }),
  },
}));
vi.mock("../../../lib/server", () => ({
  getOrganizationsBlockingAccountDeletion: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
  syncSubscriptionSeats: vi.fn<() => Promise<void>>(async () => undefined),
}));
vi.mock("@workspace/shared/events", () => ({
  emitUserDeleted: vi.fn<(userId: string) => Promise<void>>(
    async () => undefined,
  ),
}));

const { emitUserDeleted } = await import("@workspace/shared/events");
const { deleteUser } = await import("../delete");

describe("user delete hook", () => {
  it("signals the deletion once the user row is gone", async () => {
    const now = new Date();
    const user = {
      id: "deleted-user",
      name: "Deleted User",
      email: "deleted@example.test",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    };
    // The hook runs before and after Better Auth deletes the row.
    await deleteUser.before(user);
    expect(emitUserDeleted).not.toHaveBeenCalled();

    await deleteUser.after(user);
    expect(emitUserDeleted).toHaveBeenCalledWith("deleted-user");
  });
});
