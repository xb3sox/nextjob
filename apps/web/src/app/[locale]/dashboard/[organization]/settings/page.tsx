import { notFound } from "next/navigation";

import { getOrganization } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { DeleteOrganization } from "~/modules/organization/settings/delete-organization";
import { EditLogo } from "~/modules/organization/settings/edit-logo";
import { EditName } from "~/modules/organization/settings/edit-name";
import { LeaveOrganization } from "~/modules/organization/settings/leave-organization";

export const generateMetadata = getMetadata({
  title: "organization:settings.title",
  description: "organization:settings.header.description",
});

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const activeOrganization = await getOrganization({ slug: organization });

  if (!activeOrganization) {
    return notFound();
  }

  const { t } = await getTranslation({ ns: "organization" });

  return (
    <>
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <DashboardHeaderTitle>
            {t("settings.header.title")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("settings.header.description")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      <EditLogo organizationId={activeOrganization.id} />
      <EditName organizationId={activeOrganization.id} />
      <LeaveOrganization organizationId={activeOrganization.id} />
      <DeleteOrganization organizationId={activeOrganization.id} />
    </>
  );
}
