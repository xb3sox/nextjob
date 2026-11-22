"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { isKey, useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui-web/command";
import { Icons } from "@workspace/ui-web/icons";
import { Kbd } from "@workspace/ui-web/kbd";

import { buildDestinations } from "./destinations";

import type { Menu } from "./sidebar/types";

// The platform never changes while the page is open, so there is nothing to
// subscribe to; the server snapshot keeps the first render identical on both.
const subscribeToNothing = () => () => {};
const getIsApplePlatform = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
const getIsApplePlatformOnServer = () => false;

interface CommandPaletteProps {
  readonly menu: Menu;
}

/**
 * A page switcher (Ctrl/Cmd+K, or the header button for touch and screen
 * readers). It only ever navigates: choosing a page opens it. It has no
 * action that changes data, approves or submits anything, and that is what
 * keeps a keyboard shortcut safe here (nothing is submitted without the
 * approval step on the application itself).
 */
export function CommandPalette({ menu }: CommandPaletteProps) {
  const { t, i18n } = useTranslation("common");
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const isMac = useSyncExternalStore(
    subscribeToNothing,
    getIsApplePlatform,
    getIsApplePlatformOnServer,
  );
  const destinations = useMemo(() => buildDestinations(menu), [menu]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key.toLowerCase() !== "k") return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      // A modifier chord types nothing, so it is safe to take inside a field
      // too (unlike a bare letter, which the theme shortcut has to skip there).
      event.preventDefault();
      setIsOpen((open) => !open);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const label = (title: string) =>
    isKey(title, i18n, "common") ? t(title) : title;

  function handleSelect(href: string) {
    setIsOpen(false);
    router.push(href);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setIsOpen(true)}
      >
        <Icons.Search data-icon="inline-start" />
        <span className="max-md:sr-only">{t("commandPaletteTrigger")}</span>
        <Kbd dir="ltr" aria-hidden className="max-md:hidden">
          {isMac ? "⌘ K" : "Ctrl K"}
        </Kbd>
      </Button>

      <CommandDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={t("commandPaletteTitle")}
        description={t("commandPaletteDescription")}
      >
        <Command>
          <CommandInput placeholder={t("commandPalettePlaceholder")} />
          <CommandList>
            <CommandEmpty>{t("commandPaletteEmpty")}</CommandEmpty>
            <CommandGroup heading={t("commandPaletteGroup")}>
              {destinations.map((destination) => (
                <CommandItem
                  key={destination.href}
                  value={`${label(destination.title)} ${destination.parentTitle ? label(destination.parentTitle) : ""}`}
                  onSelect={() => handleSelect(destination.href)}
                >
                  <span>{label(destination.title)}</span>
                  {destination.parentTitle ? (
                    <span className="text-muted-foreground text-xs">
                      {label(destination.parentTitle)}
                    </span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
