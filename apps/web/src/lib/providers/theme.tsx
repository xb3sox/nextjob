"use client";

import { ThemeProvider as NextThemeProvider } from "next-themes";
import { useEffect, type FC } from "react";

import { THEME_RADIUS_VALUES } from "@workspace/ui";

import { appConfig } from "~/config/app";

/**
 * The brand (palette, radius, font) comes from configuration, not from the
 * user: NextJob has one look (DESIGN.md). Only light/dark is a user choice,
 * kept by next-themes. A palette saved by the old theme customizer under
 * "theme-config" is ignored.
 */
const brand = appConfig.theme;

interface ThemeProviderProps {
  readonly children: React.ReactNode;
}

export const ThemeProvider: FC<ThemeProviderProps> = ({ children }) => {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = brand.color;
    root.style.setProperty("--radius", THEME_RADIUS_VALUES[brand.radius]);
    // The brand font is the default sans; drop any override.
    root.style.removeProperty("--font-sans");
  }, []);

  return (
    <NextThemeProvider
      attribute="class"
      defaultTheme={appConfig.theme.mode}
      enableSystem
      disableTransitionOnChange
      // React 19 + next-themes: https://github.com/pacocoursey/next-themes/issues/387
      scriptProps={
        typeof window === "undefined"
          ? undefined
          : ({ type: "application/json" } as const)
      }
    >
      {children}
    </NextThemeProvider>
  );
};

ThemeProvider.displayName = "ThemeProvider";
