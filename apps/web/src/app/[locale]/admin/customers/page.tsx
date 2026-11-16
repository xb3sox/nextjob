import { parseAsArrayOf, parseAsInteger, parseAsString } from "nuqs/server";
import { createSearchParamsCache } from "nuqs/server";

import { getCustomersResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { pickBy } from "@workspace/shared/utils";

import { api } from "~/lib/api/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { CustomersDataTable } from "~/modules/admin/customers/data-table/customers-data-table";
import { getSortingStateParser } from "~/modules/common/hooks/use-data-table/common";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

export const generateMetadata = getMetadata({
  title: "admin:customers.header.title",
  description: "admin:customers.header.description",
});

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  perPage: parseAsInteger.withDefault(10),
  sort: getSortingStateParser().withDefault([{ id: "name", desc: false }]),
  q: parseAsString,
  createdAt: parseAsArrayOf(parseAsInteger),
  provider: parseAsArrayOf(parseAsString),
  subscriptions: parseAsArrayOf(parseAsInteger),
  orders: parseAsArrayOf(parseAsInteger),
});

export default async function CustomersPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const { page, perPage, sort, ...rest } =
    searchParamsCache.parse(searchParams);

  const filters = pickBy(rest, Boolean);

  const promise = handle(api.admin.customers.$get, {
    schema: getCustomersResponseSchema,
  })({
    query: {
      ...filters,
      page: page.toString(),
      perPage: perPage.toString(),
      sort: JSON.stringify(sort),
    },
  });

  const { t } = await getTranslation({ ns: "admin" });

  return (
    <div className="flex w-full flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <DashboardHeaderTitle>
            {t("customers.header.title")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("customers.header.description")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      <CustomersDataTable promise={promise} perPage={perPage} />
    </div>
  );
}
