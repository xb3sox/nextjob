import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCustomer } from "./use-customer";

const purchases = vi.hoisted(() => ({
  getAppUserID: vi.fn<() => Promise<string>>(),
  logIn: vi.fn<(id: string) => Promise<void>>(),
  restorePurchases:
    vi.fn<() => Promise<{ entitlements: { active: object } }>>(),
}));

vi.mock("react-native-purchases", () => ({ default: purchases }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-linking", () => ({}));
vi.mock("../config", () => ({ isRevenueCatEnabled: true }));
vi.mock("react", () => ({
  useMemo: (callback: () => unknown) => callback(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({ setQueryData: vi.fn<() => void>() }),
}));

describe("RevenueCat restore identity", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    purchases.restorePurchases.mockResolvedValue({
      entitlements: { active: { subscription: true } },
    });
  });

  it("refuses to restore through a stale personal store account", async () => {
    purchases.getAppUserID.mockResolvedValue("personal");
    await expect(
      useCustomer().restorePurchases?.("legacy-team"),
    ).rejects.toThrow("The store account does not match this billing account.");
    expect(purchases.restorePurchases).not.toHaveBeenCalled();
  });

  it("waits for the original organization identity before calling restore", async () => {
    let completeLogin: (() => void) | undefined;
    const login = new Promise<void>((resolve) => {
      completeLogin = resolve;
    });
    purchases.logIn.mockReturnValue(login);
    purchases.getAppUserID.mockResolvedValue("legacy-team");

    const customer = useCustomer();
    customer.identify("legacy-team");
    const restored = customer.restorePurchases?.("legacy-team");
    await Promise.resolve();

    expect(purchases.getAppUserID).not.toHaveBeenCalled();
    expect(purchases.restorePurchases).not.toHaveBeenCalled();
    completeLogin?.();
    await expect(restored).resolves.toBe(true);
    expect(purchases.restorePurchases).toHaveBeenCalledOnce();
  });
});
