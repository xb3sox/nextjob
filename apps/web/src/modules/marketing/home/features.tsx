import { BlurFade } from "@workspace/ui-web/blur-fade";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

const PILLARS = [
  { key: "ledger", icon: Icons.BadgeCheck },
  { key: "tailoring", icon: Icons.ShieldCheck },
  { key: "gates", icon: Icons.Eye },
  { key: "receipts", icon: Icons.FileText },
  { key: "fit", icon: Icons.Search },
  { key: "languages", icon: Icons.Globe2 },
] as const;

export const Features = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="features"
      className="items-start! gap-10! py-24! sm:max-w-6xl! md:gap-12! md:py-32!"
    >
      <SectionHeader
        kicker={t("features.label")}
        title={t("features.title")}
        description={t("features.description")}
      />

      <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {PILLARS.map(({ key, icon: Icon }, index) => (
          <BlurFade key={key} delay={index * 0.06} inView className="h-full">
            <Card className="border-border/60 hover:border-border h-full transition-colors">
              <CardHeader className="flex flex-col gap-3">
                <span className="border-border/60 bg-muted/40 text-foreground flex size-9 items-center justify-center rounded-lg border">
                  <Icon className="size-4" />
                </span>
                <CardTitle className="text-base">
                  {t(`features.items.${key}.title`)}
                </CardTitle>
                <CardDescription>
                  {t(`features.items.${key}.description`)}
                </CardDescription>
              </CardHeader>
            </Card>
          </BlurFade>
        ))}
      </div>
    </Section>
  );
};
