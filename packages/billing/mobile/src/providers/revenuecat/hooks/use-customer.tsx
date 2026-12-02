import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { useMemo } from "react";
import { Platform } from "react-native";
import Purchases from "react-native-purchases";

import { MOBILE_STORE_LINKS, MobileStore } from "@workspace/billing";

import { BillingProvider } from "../../types";
import { isRevenueCatEnabled } from "../config";

const identify = (userId: string, traits?: Record<string, string | null>) => {
  if (!isRevenueCatEnabled) {
    return;
  }

  void Purchases.logIn(userId);

  if (traits) {
    void Purchases.setAttributes(traits);
  }
};

const reset = () => {
  if (!isRevenueCatEnabled) {
    return;
  }

  void (async () => {
    const isAnonymous = await Purchases.isAnonymous();
    if (isAnonymous) {
      return;
    }

    await Purchases.logOut();
  })();
};

const linkToPortal = async ({
  store,
  variantId,
}: {
  store: string;
  variantId?: string;
}) => {
  if (!Object.values(MobileStore).includes(store)) {
    throw new Error(`Invalid store: ${store}`);
  }

  if (
    isRevenueCatEnabled &&
    store === MobileStore.APP_STORE &&
    Platform.OS === "ios"
  ) {
    return Purchases.showManageSubscriptions();
  }

  const url = MOBILE_STORE_LINKS[store as keyof typeof MOBILE_STORE_LINKS];

  if (store === MobileStore.PLAY_STORE && variantId) {
    await Linking.openURL(`${url}?sku=${encodeURIComponent(variantId)}`);
    return;
  }

  await Linking.openURL(url);
};

const customerQueryKey = [BillingProvider.REVENUECAT, "customer"] as const;

export const useCustomer = () => {
  const queryClient = useQueryClient();
  const customer = useQuery({
    queryKey: customerQueryKey,
    // `enabled` stops automatic fetches, but refetch() still runs queryFn,
    // so the guard lives here too: no SDK call while billing is off.
    queryFn: () =>
      isRevenueCatEnabled ? Purchases.getCustomerInfo() : Promise.resolve(null),
    enabled: isRevenueCatEnabled,
    gcTime: 0,
    staleTime: 0,
  });

  const entitlements = useMemo(() => {
    return Object.values(customer.data?.entitlements.all ?? {}).map(
      (entitlement) => ({
        id: entitlement.identifier.toLowerCase(),
        active: entitlement.isActive,
        variantId: entitlement.productIdentifier,
      }),
    );
  }, [customer.data]);

  const restorePurchases = async (): Promise<boolean> => {
    const info = await Purchases.restorePurchases();
    queryClient.setQueryData(customerQueryKey, info);
    return Object.keys(info.entitlements.active).length > 0;
  };

  return {
    identify,
    restorePurchases: isRevenueCatEnabled ? restorePurchases : undefined,
    reset,
    customer: customer.data,
    entitlements,
    linkToPortal,
  } as const;
};
