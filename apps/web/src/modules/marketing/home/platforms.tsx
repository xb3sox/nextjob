import { getTranslation } from "~/lib/i18n";

// Proper nouns; identical in every locale, so they stay out of translations.
const PLATFORMS = [
  "Greenhouse",
  "Lever",
  "Workday",
  "Ashby",
  "LinkedIn",
  "Indeed",
] as const;

export const Platforms = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <section aria-label={t("platforms.label")} className="border-y">
      <div className="mx-auto flex flex-wrap items-baseline gap-y-2 px-6 py-5 sm:container">
        <p className="text-muted-foreground pe-6 font-mono text-xs">
          {t("platforms.label")}
        </p>
        {PLATFORMS.map((platform) => (
          <span
            key={platform}
            className="text-muted-foreground border-s px-5 font-mono text-[13px] first:border-s-0 first:ps-0"
          >
            {platform}
          </span>
        ))}
        <p className="text-muted-foreground/80 ms-auto hidden text-xs lg:block">
          {t("platforms.note")}
        </p>
      </div>
    </section>
  );
};
