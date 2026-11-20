"use client";

import { useTheme } from "next-themes";
import { useCallback, useSyncExternalStore } from "react";

import { useTranslation } from "@workspace/i18n";
import { ThemeMode } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";
import { useThemeModeShortcut } from "@workspace/ui-web/theme";

import { appConfig } from "~/config/app";

import type { ThemeConfig } from "@workspace/ui";

/**
 * NextJob has one brand (DESIGN.md): its palette, radius and font are not
 * user settings. People choose only between light, dark and the system's.
 */

const subscribeToNothing = () => () => undefined;

/** False while rendering on the server, so the icon matches after load. */
const useIsClient = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

const MODES = [ThemeMode.LIGHT, ThemeMode.DARK, ThemeMode.SYSTEM] as const;

const isThemeMode = (value: string): value is ThemeMode =>
  MODES.some((mode) => mode === value);

/** Light/dark toggle for the header and action bar, with its shortcut. */
const ThemeControls = () => {
  const { t } = useTranslation("common");
  const { setTheme, resolvedTheme, theme } = useTheme();
  const isClient = useIsClient();
  const isDark = isClient && resolvedTheme === ThemeMode.DARK;

  const onChange = useCallback(
    (config: ThemeConfig) => setTheme(config.mode),
    [setTheme],
  );
  useThemeModeShortcut(
    {
      ...appConfig.theme,
      mode: theme && isThemeMode(theme) ? theme : appConfig.theme.mode,
    },
    onChange,
  );

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t(
        isDark ? "theme.mode.switchToLight" : "theme.mode.switchToDark",
      )}
      onClick={() => setTheme(isDark ? ThemeMode.LIGHT : ThemeMode.DARK)}
    >
      {isDark ? (
        <Icons.Sun className="size-5" aria-hidden />
      ) : (
        <Icons.Moon className="size-5" aria-hidden />
      )}
    </Button>
  );
};

/** Light, dark or system, for the user menu. */
const ThemeModeChoice = () => {
  const { t } = useTranslation("common");
  const { setTheme, theme } = useTheme();
  const isClient = useIsClient();

  return (
    <DropdownMenuRadioGroup
      value={isClient && theme ? theme : appConfig.theme.mode}
      onValueChange={(value: string) => {
        if (isThemeMode(value)) setTheme(value);
      }}
    >
      {MODES.map((mode) => (
        <DropdownMenuRadioItem key={mode} value={mode}>
          {t(`theme.mode.${mode}`)}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
};

export { ThemeControls, ThemeModeChoice };
