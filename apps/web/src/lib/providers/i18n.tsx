import { I18nNamespaces, loadLocaleResources } from "@workspace/i18n";

import { getLocale } from "~/lib/i18n";

import { clientNamespaces } from "./client-namespaces";

import type { RouteGroup } from "./client-namespaces";

/** Sends a route group's translation namespaces to its client tree. */
export const RouteNamespaces = async ({
  group,
  children,
}: {
  group: RouteGroup;
  children: React.ReactNode;
}) => {
  const resources = await loadLocaleResources(
    await getLocale(),
    clientNamespaces[group],
  );

  return <I18nNamespaces resources={resources}>{children}</I18nNamespaces>;
};
