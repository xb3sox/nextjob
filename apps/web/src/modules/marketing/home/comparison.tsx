import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { SectionHeader } from "~/modules/marketing/home/section-header";
import { Section } from "~/modules/marketing/layout/section";

type Status = "yes" | "no" | "partial";

const COLUMNS = ["nextjob", "bots", "manual"] as const;

/**
 * NextJob against the two usual ways to apply, including the rows where it
 * does less (volume, coverage). Categories only, no named competitors, and
 * bots are marked as varying: no claim is made about what a given bot does.
 */
const ROWS: ReadonlyArray<{
  key: "approval" | "sourcing" | "receipt" | "volume" | "coverage";
  status: Record<(typeof COLUMNS)[number], Status>;
}> = [
  {
    key: "approval",
    status: { nextjob: "yes", bots: "partial", manual: "yes" },
  },
  {
    key: "sourcing",
    status: { nextjob: "yes", bots: "partial", manual: "partial" },
  },
  {
    key: "receipt",
    status: { nextjob: "yes", bots: "partial", manual: "partial" },
  },
  {
    key: "volume",
    status: { nextjob: "partial", bots: "partial", manual: "partial" },
  },
  {
    key: "coverage",
    status: { nextjob: "partial", bots: "partial", manual: "yes" },
  },
];

export const Comparison = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Section
      id="comparison"
      className="items-start! gap-12! border-t py-20! md:gap-16! md:py-28!"
    >
      <SectionHeader
        title={t("comparison.title")}
        description={t("comparison.description")}
      />

      {/* Phones get one card per row; four columns do not fit. */}
      <ul className="grid w-full gap-4 md:hidden">
        {ROWS.map((row) => (
          <li key={row.key} className="rounded-xl border p-4">
            <h3 className="text-sm font-medium">
              {t(`comparison.rows.${row.key}.label`)}
            </h3>
            <dl className="mt-3 grid gap-2.5 text-sm">
              {COLUMNS.map((column) => (
                <div key={column} className="grid grid-cols-[7rem_1fr] gap-3">
                  <dt
                    className={cn(
                      "text-muted-foreground",
                      column === "nextjob" && "text-foreground font-medium",
                    )}
                  >
                    {t(`comparison.columns.${column}`)}
                  </dt>
                  <dd className="flex items-start gap-2">
                    <StatusIcon status={row.status[column]} />
                    <span>
                      <span className="sr-only">
                        {t(`comparison.status.${row.status[column]}`)}:{" "}
                      </span>
                      {t(`comparison.rows.${row.key}.${column}`)}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      <div className="hidden w-full min-w-0 rounded-xl border md:block">
        <table className="w-full text-start text-sm">
          <caption className="sr-only">{t("comparison.caption")}</caption>
          <thead className="bg-muted/40">
            <tr className="border-b">
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {t("comparison.feature")}
              </th>
              {COLUMNS.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className={cn(
                    "px-4 py-3 text-start font-medium",
                    column === "nextjob" && "text-foreground bg-muted/60",
                  )}
                >
                  {t(`comparison.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {ROWS.map((row) => (
              <tr key={row.key}>
                <th
                  scope="row"
                  className="px-4 py-4 text-start align-top font-medium"
                >
                  {t(`comparison.rows.${row.key}.label`)}
                </th>
                {COLUMNS.map((column) => (
                  <td
                    key={column}
                    className={cn(
                      "px-4 py-4 align-top",
                      column === "nextjob" && "bg-muted/30",
                    )}
                  >
                    <span className="flex items-start gap-2">
                      <StatusIcon status={row.status[column]} />
                      <span>
                        <span className="sr-only">
                          {t(`comparison.status.${row.status[column]}`)}:{" "}
                        </span>
                        <span
                          className={cn(
                            row.status[column] === "no" &&
                              "text-muted-foreground",
                          )}
                        >
                          {t(`comparison.rows.${row.key}.${column}`)}
                        </span>
                      </span>
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
};

const StatusIcon = ({ status }: { status: Status }) => {
  if (status === "yes")
    return (
      <Icons.Check
        className="text-success mt-0.5 size-4 shrink-0"
        strokeWidth={3}
        aria-hidden
      />
    );
  if (status === "no")
    return (
      <Icons.X
        className="text-muted-foreground mt-0.5 size-4 shrink-0"
        aria-hidden
      />
    );
  return (
    <Icons.Minus className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
  );
};
