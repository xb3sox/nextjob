"use client";

import dayjs from "dayjs";
import * as i18next from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import resourcesToBackend from "i18next-resources-to-backend";
import { useContext, useEffect, useState } from "react";
import {
  I18nContext,
  I18nextProvider,
  initReactI18next,
  useTranslation as useTranslationBase,
} from "react-i18next";
import * as z from "zod";

import { logger } from "@workspace/shared/logger";

import { getInitOptions, config } from "../config";
import { getValidationLocale, loadTranslation } from "../utils";

import type {
  i18n,
  FlatNamespace,
  Namespace,
  KeyPrefix,
  Resource,
} from "i18next";
import type { FallbackNs, UseTranslationOptions } from "react-i18next";

let client: i18n | null = null;

let iteration = 0;
const MAX_ITERATIONS = 20;

const createBackend = () =>
  resourcesToBackend(
    async (
      language: (typeof config.locales)[number],
      namespace: (typeof config.namespaces)[number],
      callback,
    ) => {
      const data = await loadTranslation(language, namespace);
      return callback(null, data);
    },
  );

export const initializeI18nClient = async ({
  locale,
  defaultLocale,
  ns,
}: {
  locale?: string;
  defaultLocale?: string;
  ns?: Namespace;
} = {}) => {
  if (client) {
    return client;
  }

  const loadedLanguages = new Set<string>();
  const loadedNamespaces = new Set<string>();
  const i18n = i18next.createInstance();

  await i18n
    .use(initReactI18next)
    .use(
      resourcesToBackend(
        async (
          language: (typeof config.locales)[number],
          namespace: (typeof config.namespaces)[number],
          callback,
        ) => {
          const data = await loadTranslation(language, namespace);

          if (!loadedLanguages.has(language)) {
            loadedLanguages.add(language);
          }

          if (!loadedNamespaces.has(namespace)) {
            loadedNamespaces.add(namespace);
          }

          return callback(null, data);
        },
      ),
    )
    .use(LanguageDetector)
    .init(
      {
        ...getInitOptions({
          locale,
          defaultLocale,
          ns,
        }),
        detection: {
          order: ["htmlTag", "cookie", "navigator"],
          caches: ["cookie"],
          lookupCookie: config.cookie,
        },
      },
      (err) => {
        if (err) {
          logger.error("Error initializing i18n client", err);
        }
      },
    );

  if (iteration >= MAX_ITERATIONS) {
    logger.debug(`Max iterations reached: ${MAX_ITERATIONS}`);

    client = i18n;
    z.config(getValidationLocale(i18n.language)());
    return client;
  }

  if (loadedLanguages.size === 0 || loadedNamespaces.size === 0) {
    iteration++;

    logger.debug(
      `Keeping component from rendering if no languages or namespaces are loaded. Iteration: ${iteration}. Will stop after ${MAX_ITERATIONS} iterations.`,
    );

    throw new Error("No languages or namespaces loaded");
  }

  client = i18n;
  z.config(getValidationLocale(i18n.language)());
  return client;
};

const createI18nClientFromResources = ({
  locale,
  defaultLocale,
  ns,
  resources,
}: {
  locale?: string;
  defaultLocale?: string;
  ns?: Namespace;
  resources: Resource;
}) => {
  const instance = i18next.createInstance();
  // Only the namespaces sent with the page are preloaded; route groups add
  // theirs through `I18nNamespaces`, and any other one loads on demand.
  const bundled = config.namespaces.filter(
    (namespace) => resources[locale ?? ""]?.[namespace],
  );

  void instance
    .use(initReactI18next)
    .use(createBackend())
    .init({
      ...getInitOptions({
        locale,
        defaultLocale,
        ns: ns ?? (bundled.length > 0 ? bundled : undefined),
      }),
      resources,
      partialBundledLanguages: true,
      react: { useSuspense: false },
    });

  return instance;
};

export const useTranslation = <
  Ns extends FlatNamespace | FlatNamespace[] | undefined = undefined,
  KPrefix extends KeyPrefix<FallbackNs<Ns>> = undefined,
>(
  ns?: Ns,
  options?: UseTranslationOptions<KPrefix>,
) => useTranslationBase<Ns, KPrefix>(ns, options);

export const getI18n = async ({
  locale,
  defaultLocale,
  ns,
}: {
  locale?: string;
  defaultLocale?: string;
  ns?: Namespace;
}) => {
  if (!client) {
    return initializeI18nClient({ locale, defaultLocale, ns });
  }

  await client.changeLanguage(locale);
  dayjs.locale(locale);
  z.config(getValidationLocale(locale ?? client.language)());

  if (ns) {
    await client.loadNamespaces(ns);
  }
  return client;
};

export const I18nProvider = ({
  children,
  locale,
  defaultLocale,
  ns,
  resources,
}: {
  children: React.ReactNode;
  locale?: string;
  defaultLocale?: string;
  ns?: Namespace;
  resources?: Resource;
}) => {
  const [i18nClient, setI18nClient] = useState<i18n | null>(() => {
    // On the server every request gets its own instance: route groups add
    // namespaces to it (`I18nNamespaces`), and a shared one would let SSR
    // resolve keys from earlier requests that the browser does not have.
    const isServer = !("window" in globalThis);

    if (!isServer && client && (!locale || client.language === locale)) {
      return client;
    }

    if (!resources) {
      return null;
    }

    const instance = createI18nClientFromResources({
      locale,
      defaultLocale,
      ns,
      resources,
    });
    if (!isServer) {
      client = instance;
    }
    z.config(getValidationLocale(instance.language)());
    return instance;
  });

  useEffect(() => {
    if (i18nClient) {
      return;
    }

    void (async () => {
      setI18nClient(await getI18n({ locale, defaultLocale, ns }));
    })();
  }, [i18nClient, locale, defaultLocale, ns]);

  useEffect(() => {
    if (i18nClient) {
      void i18nClient.changeLanguage(locale);
      z.config(getValidationLocale(locale)());
    }
  }, [locale, i18nClient]);

  if (!i18nClient) {
    return null;
  }

  z.config(getValidationLocale(i18nClient.language)());
  dayjs.locale(locale);

  return <I18nextProvider i18n={i18nClient}>{children}</I18nextProvider>;
};

/**
 * Adds a route group's namespaces to the client created by `I18nProvider`, so
 * the root only ships the namespaces every route needs. Bundles are added
 * during render (idempotently) so the group's first render already has them.
 */
export const I18nNamespaces = ({
  children,
  resources,
}: {
  children: React.ReactNode;
  resources: Resource;
}) => {
  const instance = useContext(I18nContext)?.i18n;

  if (instance) {
    for (const [language, namespaces] of Object.entries(resources)) {
      for (const [namespace, data] of Object.entries(namespaces)) {
        if (!instance.hasResourceBundle(language, namespace)) {
          instance.addResourceBundle(language, namespace, data, true, true);
        }
      }
    }
  }

  return children;
};

export type { ParseKeys as TranslationKey } from "i18next";
