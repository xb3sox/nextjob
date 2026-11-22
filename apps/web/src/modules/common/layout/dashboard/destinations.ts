import type { Menu } from "./sidebar/types";

export interface Destination {
  readonly href: string;
  /** The menu title key (or literal), translated by the caller. */
  readonly title: string;
  /** The page it sits under (a Settings subpage), when it has one. */
  readonly parentTitle?: string;
}

/**
 * Every page the dashboard menu leads to, flattened in menu order, for the
 * command palette. A parent and its first child often share one address, so
 * each address is listed once.
 */
export const buildDestinations = (menu: Menu): Destination[] => {
  const seen = new Set<string>();
  const destinations: Destination[] = [];

  const visit = (items: Menu, parentTitle?: string) => {
    for (const group of items) {
      for (const item of group.items) {
        if (!seen.has(item.href)) {
          seen.add(item.href);
          destinations.push(
            parentTitle
              ? { href: item.href, title: item.title, parentTitle }
              : { href: item.href, title: item.title },
          );
        }
        if (item.menu) visit(item.menu, item.title);
      }
    }
  };

  visit(menu);
  return destinations;
};
