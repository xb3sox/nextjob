import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import { memo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  config,
  I18nProvider as I18nClientProvider,
  isRTL,
} from "@workspace/i18n";
import {
  DirectionProvider,
  DirectionRoot,
} from "@workspace/ui-mobile/direction";

import { appConfig } from "~/config/app";

export const useI18nConfig = create<{
  config: {
    locale?: string;
  };
  setConfig: (config: { locale?: string }) => void;
}>()(
  persist(
    (set) => ({
      config: { locale: getLocales()[0].languageCode ?? config.defaultLocale },
      setConfig: (config) => set({ config }),
    }),
    {
      name: "i18n-config",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

/**
 * Whether the app's chosen language is written right to left.
 *
 * Use this, not `I18nManager.isRTL`, for anything that points or moves
 * (chevrons, swipes). The layout direction follows the language chosen in
 * the app, and `I18nManager` cannot: expo-localization resets React Native's
 * forced direction on every launch, so `I18nManager.isRTL` only ever
 * reflects the device's language.
 */
export const useIsRTL = () =>
  useI18nConfig((state) => isRTL(state.config.locale ?? appConfig.locale));

interface I18nProviderProps {
  readonly children: React.ReactNode;
}

export const I18nProvider = memo<I18nProviderProps>(({ children }) => {
  const config = useI18nConfig((state) => state.config);
  const isRightToLeft = useIsRTL();

  return (
    <I18nClientProvider locale={config.locale} defaultLocale={appConfig.locale}>
      {/* Lays every screen out in the language's direction, without a reload.
          Modals and overlays read the same direction from the provider. */}
      <DirectionProvider value={isRightToLeft ? "rtl" : "ltr"}>
        <DirectionRoot>{children}</DirectionRoot>
      </DirectionProvider>
    </I18nClientProvider>
  );
});

I18nProvider.displayName = "I18nProvider";
