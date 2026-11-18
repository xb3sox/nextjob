import { config, getPathname, isKey } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";

import type { TranslationKey } from "@workspace/i18n";
import type { Metadata, Viewport } from "next";

type OpenGraphType =
  | "article"
  | "book"
  | "music.song"
  | "music.album"
  | "music.playlist"
  | "music.radio_station"
  | "profile"
  | "website"
  | "video.tv_show"
  | "video.other"
  | "video.movie"
  | "video.episode";

interface SeoProps {
  readonly title?: TranslationKey | (string & Record<never, never>);
  readonly description?: TranslationKey | (string & Record<never, never>);
  readonly image?: string;
  readonly url?: string;
  readonly canonical?: string;
  /** Unprefixed route path (e.g. "/pricing"); emits canonical + hreflang alternates for every locale. */
  readonly path?: string;
  readonly type?: OpenGraphType;
  readonly images?: {
    url: string;
    width: number;
    height: number;
    alt?: string;
  }[];
}

const SITE_NAME_SEPARATOR = " | ";
export const SITE_NAME_TEMPLATE = `%s${SITE_NAME_SEPARATOR}${appConfig.name}`;

export const resolveMetadataBase = (rawUrl?: string): URL => {
  if (!rawUrl?.trim()) return new URL("http://localhost:3000");
  try {
    const formatted =
      rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
        ? rawUrl
        : `https://${rawUrl}`;
    return new URL(formatted);
  } catch {
    return new URL("http://localhost:3000");
  }
};

/** Locales whose social card is drawn in their own language. */
const LOCALIZED_CARD_LOCALES: ReadonlySet<string> = new Set(["es"]);

/**
 * The NextJob social card drawn by app/[locale]/opengraph-image.tsx (the
 * static /opengraph-image.png was TurboStarter's), in the page's language
 * when the card has one. The default locale is served without a prefix,
 * so its card is /opengraph-image; Arabic uses that English card because
 * the image renderer cannot shape Arabic script.
 */
const defaultImageFor = (locale: string) => ({
  url: `${resolveMetadataBase(appConfig.url).origin}${
    locale !== appConfig.locale && LOCALIZED_CARD_LOCALES.has(locale)
      ? `/${locale}`
      : ""
  }/opengraph-image`,
  width: 1200,
  height: 630,
  alt: appConfig.name,
});

export const getMetadata =
  (
    {
      title,
      description = "marketing:product.description",
      url,
      canonical,
      path,
      images,
      type = "website",
    } = {} as SeoProps,
  ) =>
  async ({
    params,
  }: {
    params?: Promise<{ locale: string }>;
  }): Promise<Metadata> => {
    const { t, i18n } = await getTranslation({
      locale: (await params)?.locale,
    });
    const locale = (await params)?.locale ?? appConfig.locale;
    // A caller's own images win; otherwise the card in the page's language.
    const pageImages = images ?? [defaultImageFor(locale)];

    const common = {
      ...(title && {
        title: isKey(title, i18n) ? (t(title) as string) : title,
      }),
      description: isKey(description, i18n)
        ? (t(description) as string)
        : description,
    };

    // hreflang alternates: default locale is served at "/", others at "/{locale}/..."
    // (mirrors the sitemap entry mapping).
    const alternates: Metadata["alternates"] = path
      ? {
          canonical:
            canonical ??
            `${appConfig.url}${getPathname({ path, locale, defaultLocale: appConfig.locale })}`,
          languages: Object.fromEntries(
            config.locales.map((alternateLocale) => [
              alternateLocale,
              `${appConfig.url}${getPathname({
                path,
                locale: alternateLocale,
                defaultLocale: appConfig.locale,
              })}`,
            ]),
          ),
        }
      : canonical
        ? { canonical }
        : undefined;

    return {
      metadataBase: resolveMetadataBase(appConfig.url),
      ...common,
      openGraph: {
        ...common,
        url: url ?? canonical ?? appConfig.url,
        siteName: appConfig.name,
        type,
        images: pageImages,
      },
      ...(alternates && { alternates }),
      twitter: {
        card: "summary_large_image" as const,
        images: pageImages,
      },
    };
  };

export const DEFAULT_METADATA: Metadata = {
  ...(await getMetadata()({
    params: Promise.resolve({ locale: appConfig.locale }),
  })),
  title: {
    template: SITE_NAME_TEMPLATE,
    default: appConfig.name,
  },
  metadataBase: resolveMetadataBase(appConfig.url),
};

export const DEFAULT_VIEWPORT: Viewport = {
  themeColor: [
    // The ink theme's paper (light) and night (dark) backgrounds.
    { media: "(prefers-color-scheme: light)", color: "#f7f6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1018" },
  ],
};
