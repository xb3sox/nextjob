import { redirect } from "next/navigation";
import { Suspense } from "react";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";
import { AutomationCard } from "~/modules/nextjob/automation-card";
import { NotificationsCard } from "~/modules/nextjob/notifications-card";
import { PrivacyDataCard } from "~/modules/nextjob/privacy-data-card";
import { DeleteAccount } from "~/modules/user/settings/general/delete-account";
import { EditAvatar } from "~/modules/user/settings/general/edit-avatar";
import { EditName } from "~/modules/user/settings/general/edit-name";
import { LanguageSwitcher } from "~/modules/user/settings/general/language-switcher";

export const generateMetadata = getMetadata({
  title: "auth:account.settings.title",
  description: "auth:account.settings.header.description",
  path: pathsConfig.dashboard.user.settings.index,
});

export default async function SettingsPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;
  const { t } = await getTranslation({ ns: "auth" });

  return (
    <>
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <DashboardHeaderTitle>
            {t("account.settings.header.title")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("account.settings.header.description")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      <EditAvatar user={user} />
      <EditName user={user} />
      <LanguageSwitcher />
      <Suspense>
        <AutomationCard userId={user.id} />
      </Suspense>
      <NotificationsCard />
      <PrivacyDataCard />
      <DeleteAccount user={user} />
    </>
  );
}
