import { redirect } from "next/navigation";

import { getBillingSummaryResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { BillingReference } from "@workspace/billing";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { BillingEmpty } from "~/modules/billing/settings/billing-empty";
import { OrdersList } from "~/modules/billing/settings/orders/list/orders-list";
import { BillingInfo } from "~/modules/billing/settings/portal/billing-info";
import { SubscriptionsList } from "~/modules/billing/settings/subscriptions/list/subscriptions-list";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

export const generateMetadata = getMetadata({
  title: "billing",
  description: "billing:settings.information.description",
  path: pathsConfig.dashboard.user.settings.billing,
});

export default async function BillingPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;
  const { t } = await getTranslation({ ns: ["common", "billing"] });
  const header = (
    <DashboardHeader>
      <div className="flex flex-col gap-1">
        <DashboardHeaderTitle>{t("common:billing")}</DashboardHeaderTitle>
        <DashboardHeaderDescription>
          {t("billing:settings.information.description")}
        </DashboardHeaderDescription>
      </div>
    </DashboardHeader>
  );

  const summary = await handle(api.billing.summary.$get, {
    schema: getBillingSummaryResponseSchema,
  })({
    query: {
      referenceId: user.id,
    },
  });

  if (
    summary.every(
      (customer) => !customer.subscriptions.length && !customer.orders.length,
    )
  ) {
    return (
      <>
        {header}
        <BillingEmpty />
      </>
    );
  }

  return (
    <>
      {header}
      <SubscriptionsList
        referenceId={user.id}
        referenceType={BillingReference.USER}
      />
      <OrdersList referenceId={user.id} referenceType={BillingReference.USER} />
      <BillingInfo
        referenceId={user.id}
        referenceType={BillingReference.USER}
      />
    </>
  );
}
