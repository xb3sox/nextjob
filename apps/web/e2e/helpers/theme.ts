import type { Page } from "@playwright/test";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Starts every page in the given theme (next-themes reads `theme`). */
export const startInTheme = async (page: Page, theme: Theme) => {
  await page.addInitScript((value) => {
    try {
      window.localStorage.setItem("theme", value);
    } catch {
      // Storage may be unavailable; the media query below still applies.
    }
  }, theme);
  // Reduced motion shows scroll-revealed content at once, so axe checks it
  // instead of skipping it while it is still transparent.
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
};
