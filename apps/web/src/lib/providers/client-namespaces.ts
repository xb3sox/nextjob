import type { config } from "@workspace/i18n";

type TranslationNamespace = (typeof config.namespaces)[number];

/**
 * The client translation namespaces each part of the app ships (#557). The
 * root sends `root` to every route; a route group layout adds its own list
 * through `RouteNamespaces`. `client-namespaces.test.ts` checks that every
 * client `useTranslation` call is covered.
 */
export const clientNamespaces = {
  root: ["common"],
  marketing: ["marketing", "billing", "auth"],
  auth: ["auth", "organization"],
  dashboard: ["dashboard", "auth", "organization", "billing"],
  admin: ["admin", "auth", "organization", "billing"],
} as const satisfies Record<string, readonly TranslationNamespace[]>;

export type RouteGroup = Exclude<keyof typeof clientNamespaces, "root">;
