import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

import type {
  TodayAction,
  TodayActionItem,
  TodayActionKind,
} from "@workspace/api/nextjob";

/** Where each kind of action is done, and how its items are reached. */
const ACTION_LINKS: Record<
  TodayActionKind,
  { area: string; item: (item: TodayActionItem) => string }
> = {
  verifySubmission: {
    area: pathsConfig.dashboard.user.applications,
    item: (item) =>
      `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(item.id)}`,
  },
  approveApplication: {
    area: pathsConfig.dashboard.user.applications,
    item: (item) =>
      `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(item.id)}`,
  },
  submitApplication: {
    area: pathsConfig.dashboard.user.applications,
    item: (item) =>
      `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(item.id)}`,
  },
  prepareInterview: {
    area: pathsConfig.dashboard.user.interview,
    item: () => pathsConfig.dashboard.user.interview,
  },
  followUp: {
    area: pathsConfig.dashboard.user.applications,
    item: (item) =>
      `${pathsConfig.dashboard.user.applications}?id=${encodeURIComponent(item.id)}`,
  },
  reviewClaim: {
    area: pathsConfig.dashboard.user.career,
    item: () => pathsConfig.dashboard.user.career,
  },
  newMatches: {
    area: pathsConfig.dashboard.user.jobs,
    item: () => pathsConfig.dashboard.user.jobs,
  },
};

type ItemDateLabel = "submitted" | "approved" | "scheduled" | "due" | "posted";

/** Which date an item shows, by kind. */
const ITEM_DATE_LABEL: Record<TodayActionKind, ItemDateLabel | null> = {
  verifySubmission: "submitted",
  approveApplication: null,
  submitApplication: "approved",
  prepareInterview: "scheduled",
  followUp: "due",
  reviewClaim: null,
  newMatches: "posted",
};

const formatDay = (
  iso: string,
  locale: string,
  timeZone: string | null,
): string | null => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      ...(timeZone ? { timeZone } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

/**
 * The Today queue: one section per action that needs the candidate, most
 * urgent first, each with its first few items and a link to where it is
 * done. Server-rendered; the data comes from getTodayActionQueue.
 */
export const TodayQueue = async ({
  actions,
  locale,
  timeZone,
}: {
  readonly actions: readonly TodayAction[];
  readonly locale: string;
  readonly timeZone: string | null;
}) => {
  const { t } = await getTranslation({ ns: "dashboard" });

  if (actions.length === 0) {
    return (
      <section className="border-border flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
        <h2 className="text-lg font-semibold">{t("nextjob.today.empty")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("nextjob.today.emptyHint")}
        </p>
        <TurboLink
          href={pathsConfig.dashboard.user.jobs}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("nextjob.today.emptyCta")}
        </TurboLink>
      </section>
    );
  }

  return (
    <ol className="divide-border border-border divide-y rounded-lg border">
      {actions.map((action) => {
        const links = ACTION_LINKS[action.kind];
        const dateLabel = ITEM_DATE_LABEL[action.kind];
        const headingId = `today-${action.kind}`;
        const more = action.count - action.items.length;
        return (
          <li key={action.kind} className="flex flex-col gap-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h2
                  id={headingId}
                  className="flex items-center gap-2 text-base font-semibold"
                >
                  {t(`nextjob.today.actions.${action.kind}.title`)}
                  <span className="bg-muted text-foreground rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
                    {action.count}
                  </span>
                </h2>
                <p className="text-muted-foreground text-sm text-pretty">
                  {t(`nextjob.today.actions.${action.kind}.hint`)}
                </p>
              </div>
              <TurboLink
                href={links.area}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                aria-describedby={headingId}
              >
                {t(`nextjob.today.actions.${action.kind}.cta`)}
                <Icons.ArrowRight className="rtl:rotate-180" aria-hidden />
              </TurboLink>
            </div>
            <ul className="flex flex-col gap-1" aria-labelledby={headingId}>
              {action.items.map((item) => {
                const day =
                  dateLabel && item.at
                    ? formatDay(item.at, locale, timeZone)
                    : null;
                const dateText =
                  dateLabel && day
                    ? t(`nextjob.today.dates.${dateLabel}`, { date: day })
                    : null;
                return (
                  <li key={item.id}>
                    <TurboLink
                      href={links.item(item)}
                      className="hover:bg-muted focus-visible:ring-ring flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2"
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{item.title}</span>
                        {item.subtitle ? (
                          <span className="text-muted-foreground">
                            {" · "}
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      {dateText ? (
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {dateText}
                        </span>
                      ) : null}
                    </TurboLink>
                  </li>
                );
              })}
              {more > 0 ? (
                <li className="text-muted-foreground px-2 text-xs">
                  {t("nextjob.today.more", { count: more })}
                </li>
              ) : null}
            </ul>
          </li>
        );
      })}
    </ol>
  );
};
