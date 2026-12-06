import { describe, expect, it } from "vitest";

import ar from "@workspace/i18n/translations/ar/dashboard.json";
import en from "@workspace/i18n/translations/en/dashboard.json";
import es from "@workspace/i18n/translations/es/dashboard.json";

interface TranslationTree {
  [key: string]: string | TranslationTree;
}

const LOCALES: Record<string, TranslationTree> = { en, es, ar };

const leaves = (tree: TranslationTree, prefix = ""): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string"
      ? [[path, value] as [string, string]]
      : leaves(value, path);
  });

const valueAt = (tree: TranslationTree, path: string): string | undefined => {
  let node: string | TranslationTree | undefined = tree;
  for (const part of path.split(".")) {
    if (node === undefined || typeof node === "string") return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
};

// Internal jargon per locale: the words the product team uses, not users.
const JARGON: Record<string, RegExp> = {
  en: /\bledger\b|\bvouch|receipt hash|\bhash\b|SHA-256/i,
  es: /registro verificado|mi registro|mezcla del registro|respaldar tu trabajo|respaldos|\bhash\b|SHA-256/i,
  ar: /سجلّي الموثّق|سجلك الموثّق|تركيب السجل|توثيق كفاءتك|توثيق جودة|توثيقًا مطابقًا|التوثيقات|بصمة|SHA-256/,
};

describe("dashboard copy", () => {
  it.each(Object.keys(LOCALES))(
    "%s has no internal jargon in user-facing copy",
    (locale) => {
      const offenders = leaves(LOCALES[locale] ?? {})
        .filter(([, value]) => JARGON[locale]?.test(value))
        .map(([path, value]) => `${path}: ${value}`);
      expect(offenders).toEqual([]);
    },
  );

  it.each([
    ["en", "Prepare application"],
    ["es", "Preparar solicitud"],
    ["ar", "تحضير الطلب"],
  ])("%s names the job CTA for what it does", (locale, label) => {
    expect(
      valueAt(
        LOCALES[locale] ?? {},
        "nextjob.findJobs.workspace.tailorAndApply",
      ),
    ).toBe(label);
  });

  it.each(Object.keys(LOCALES))(
    "%s never calls a heuristic trust score Verified",
    (locale) => {
      for (const path of [
        "nextjob.trust.trusted",
        "nextjob.dashboard.verifiedSource",
      ]) {
        const label = valueAt(LOCALES[locale] ?? {}, path);
        expect(label).toBeDefined();
        expect(label).not.toMatch(/verif|موث/i);
      }
    },
  );

  it.each([
    ["en", "You marked this as submitted", "No employer confirmation added"],
    ["es", "La marcaste como enviada", "Sin confirmación del empleador"],
    ["ar", "حدّدت هذا الطلب كمُرسل", "لم تُضف تأكيدًا من جهة العمل"],
  ])("%s describes a self-reported submission honestly", (locale, a, b) => {
    const tree = LOCALES[locale] ?? {};
    expect(
      valueAt(tree, "nextjob.applications.workspace.selfReportedTitle"),
    ).toContain(a);
    expect(
      valueAt(tree, "nextjob.applications.workspace.selfReportedNoEvidence"),
    ).toContain(b);
    // An extension-recorded submission must not claim the user marked it.
    expect(
      valueAt(tree, "nextjob.applications.workspace.extensionRecordedTitle"),
    ).not.toContain(a);
  });
});
