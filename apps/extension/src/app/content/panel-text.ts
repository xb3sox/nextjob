import type { ContentStrings } from "~/lib/messaging";

export type Values = Readonly<Record<string, string | number>>;

export interface PanelText {
  readonly t: (key: string, values?: Values) => string;
  readonly dir: "rtl" | "ltr";
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Looks up the in-page panel's copy sent by the background (the content
 * script cannot load translation chunks). Mirrors i18next for what the
 * panel needs: `{{name}}` interpolation and plural keys picked by
 * Intl.PluralRules (`_zero` first for a count of 0, then the category,
 * then `_other`). An unknown key returns the key itself.
 */
export const createPanelText = ({
  locale,
  dir,
  strings,
}: ContentStrings): PanelText => {
  const rules = new Intl.PluralRules(locale);
  const lookup = (path: string): string | undefined => {
    let node: unknown = strings;
    for (const part of path.split(".")) {
      if (!isRecord(node)) return undefined;
      node = node[part];
    }
    return typeof node === "string" ? node : undefined;
  };
  const t = (key: string, values: Values = {}): string => {
    const { count } = values;
    const plural =
      typeof count === "number"
        ? ((count === 0 ? lookup(`${key}_zero`) : undefined) ??
          lookup(`${key}_${rules.select(count)}`) ??
          lookup(`${key}_other`))
        : undefined;
    const template = plural ?? lookup(key) ?? key;
    return template.replaceAll(/\{\{\s*(\w+)\s*\}\}/g, (_match, name: string) =>
      String(values[name] ?? ""),
    );
  };
  return { t, dir };
};

/**
 * The localized copy from the background, or null when it does not arrive
 * within timeoutMs or carries no strings (the caller keeps English). A
 * rejected request rejects, for the caller to log.
 */
export const loadPanelText = async (
  request: () => Promise<ContentStrings>,
  timeoutMs = 3000,
): Promise<PanelText | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    const response = await Promise.race([request(), timeout]);
    if (
      !response ||
      !isRecord(response.strings) ||
      Object.keys(response.strings).length === 0
    ) {
      return null;
    }
    return createPanelText(response);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * A status line kept as keys, not text, so it is worded with the copy in
 * use when it renders: a status set before the localized copy arrived is
 * shown in the page's language once it does.
 */
export interface StatusPart {
  readonly key: string;
  readonly values?: Values;
}

export const statusPart = (key: string, values?: Values): StatusPart => ({
  key,
  values,
});

export const formatStatus = (
  parts: readonly StatusPart[],
  text: PanelText,
): string => parts.map(({ key, values }) => text.t(key, values)).join(" — ");
