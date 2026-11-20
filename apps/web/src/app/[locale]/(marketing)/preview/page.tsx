import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { GuestPreviewForm } from "~/modules/marketing/guest-preview/guest-preview-form";
import {
  Section,
  SectionBadge,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "~/modules/marketing/layout/section";

export const generateMetadata = getMetadata({
  title: "marketing:guestPreview.label",
  description: "marketing:guestPreview.description",
  path: pathsConfig.marketing.preview,
});

export default async function GuestPreviewPage() {
  const { t } = await getTranslation({ ns: "marketing" });
  return (
    <>
      <Section className="items-start!">
        <SectionHeader>
          <SectionBadge>{t("guestPreview.label")}</SectionBadge>
          <SectionTitle>{t("guestPreview.title")}</SectionTitle>
          <SectionDescription>
            {t("guestPreview.description")}
          </SectionDescription>
        </SectionHeader>
      </Section>
      <GuestPreviewForm />
    </>
  );
}
