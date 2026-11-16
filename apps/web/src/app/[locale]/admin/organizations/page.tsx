import {
  createSearchParamsCache,
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
} from "nuqs/server";

import { getOrganizationsResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { pickBy } from "@workspace/shared/utils";

import { api } from "~/lib/api/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { OrganizationsDataTable } from "~/modules/admin/organizations/data-table/organizations-data-table";
import { getSortingStateParser } from "~/modules/common/hooks/use-data-table/common";
import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

export const generateMetadata = getMetadata({
  title: "admin:organizations.header.title",
  description: "admin:organizations.header.description",
});

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  perPage: parseAsInteger.withDefault(10),
  sort: getSortingStateParser().withDefault([{ id: "name", desc: false }]),
  q: parseAsString,
  createdAt: parseAsArrayOf(parseAsInteger),
  members: parseAsArrayOf(parseAsInteger),
});

export default async function OrganizationsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const { page, perPage, sort, ...rest } =
    searchParamsCache.parse(searchParams);

  const filters = pickBy(rest, Boolean);

  const promise = handle(api.admin.organizations.$get, {
    schema: getOrganizationsResponseSchema,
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
            {t("organizations.header.title")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("organizations.header.description")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      <OrganizationsDataTable promise={promise} perPage={perPage} />
    </div>
  );
}
