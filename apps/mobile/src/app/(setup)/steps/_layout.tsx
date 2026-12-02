import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, Slot, usePathname } from "expo-router";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-mobile/button";
import { Icons } from "@workspace/ui-mobile/icons";

import { pathsConfig } from "~/config/paths";
import { useIsRTL } from "~/lib/providers/i18n";
import { SafeAreaView } from "~/modules/common/styled";
import { getSetupStep, setupSteps } from "~/modules/setup/setup-progress";

const useSetupStepsStore = create<{
  current: number;
  isHydrated: boolean;
  setCurrent: (current: number) => void;
  markHydrated: () => void;
}>()(
  persist(
    (set) => ({
      current: 0,
      isHydrated: false,
      setCurrent: (current) => set({ current }),
      markHydrated: () => set({ isHydrated: true }),
    }),
    {
      name: "setup-steps",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ current }) => ({ current }),
      onRehydrateStorage: (state) => () => state.markHydrated(),
    },
  ),
);

export const useSetupSteps = () => {
  const pathname = usePathname();
  const current = useSetupStepsStore((state) => state.current);
  const isHydrated = useSetupStepsStore((state) => state.isHydrated);
  const setCurrent = useSetupStepsStore((state) => state.setCurrent);
  const step = getSetupStep(current);
  const activeIndex = setupSteps.findIndex((step) => pathname === step);
  const visibleIndex = activeIndex === -1 ? current : activeIndex;

  useEffect(() => {
    if (isHydrated && activeIndex !== -1) {
      setCurrent(activeIndex);
    }
  }, [activeIndex, isHydrated, setCurrent]);

  const goNext = () => {
    const next = getSetupStep(visibleIndex + 1);
    if (next) {
      router.navigate(next);
      return;
    }

    setCurrent(-1);
    router.replace(pathsConfig.index);
  };

  const goBack = () => {
    const previous = getSetupStep(visibleIndex - 1);

    if (!previous) {
      setCurrent(-1);
      return;
    }

    router.navigate(previous);
  };

  const reset = () => {
    setCurrent(0);
  };

  return {
    current: visibleIndex,
    step,
    isHydrated,
    goNext,
    goBack,
    setCurrent,
    reset,
  };
};

export default function StepsLayout() {
  const { current, goBack, reset } = useSetupSteps();
  // Points toward the start edge: left in English, right in Arabic.
  const BackIcon = useIsRTL() ? Icons.ChevronRight : Icons.ChevronLeft;

  return (
    <SafeAreaView
      className="bg-background flex-1 pb-4"
      style={{
        paddingTop: Platform.select({
          ios: 8,
          android: 16,
        }),
      }}
    >
      <View className="flex-1 gap-2 px-6">
        <View className="w-full flex-row items-center justify-between">
          <Button
            size="icon"
            variant="outline"
            onPress={() =>
              current > 0 ? goBack() : router.replace(pathsConfig.setup.welcome)
            }
          >
            <BackIcon
              width={22}
              height={22}
              className="text-muted-foreground"
            />
          </Button>

          <View className="flex-row gap-1.5">
            {setupSteps.map((_, index) => (
              <View
                key={index}
                className={cn("bg-muted h-2 w-7 rounded-full", {
                  "bg-primary": index <= current,
                })}
              />
            ))}
          </View>

          <Button
            size="icon"
            variant="outline"
            onPress={() => {
              reset();
              router.replace(pathsConfig.setup.welcome);
            }}
          >
            <Icons.X width={20} height={20} className="text-muted-foreground" />
          </Button>
        </View>
        <Slot />
      </View>
    </SafeAreaView>
  );
}
