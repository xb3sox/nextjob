import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api";

import {
  formatTodayDay,
  TODAY_DATE_LABEL,
  TODAY_DESTINATION,
} from "./today-links";

import type { TodayDestination } from "./today-links";
import type { TodayAction } from "@workspace/api/nextjob";

const openDestination = (
  destination: TodayDestination,
  applicationId?: string,
) => {
  if (destination === "applications" && applicationId) {
    router.push({
      pathname: pathsConfig.dashboard.user.applications,
      params: { id: applicationId },
    });
    return;
  }
  if (destination === "claims") {
    router.navigate({
      pathname: pathsConfig.dashboard.user.ai,
      params: { tab: "claims" },
    });
    return;
  }
  router.navigate(pathsConfig.dashboard.user[destination]);
};

/**
 * The Today queue on the mobile home, as on the web (#365): one section per
 * action that needs the candidate, most urgent first, from
 * GET /today/actions. Words come from the shared `nextjob.today` keys.
 */
export function TodayQueue() {
  const { t, i18n } = useTranslation("dashboard");
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["nextjob", "today", "actions"],
    queryFn: async (): Promise<TodayAction[]> => {
      const res = await api.nextjob.today.actions.$get();
      if (!res.ok) throw new Error("Failed to load the Today queue");
      const json = await res.json();
      return json.actions;
    },
  });

  if (isPending) {
    return (
      <View className="items-center py-6">
        <Spinner />
      </View>
    );
  }

  if (isError) {
    return (
      <View className="border-border items-start gap-3 rounded-lg border p-4">
        <Text className="text-muted-foreground">
          {t("nextjob.dashboard.pipelineErrorDescription")}
        </Text>
        <Button variant="outline" size="sm" onPress={() => void refetch()}>
          <Text>{t("nextjob.dashboard.retry")}</Text>
        </Button>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text role="heading" aria-level={2} className="text-xl font-semibold">
          {t("nextjob.today.title")}
        </Text>
        <Text className="text-muted-foreground text-sm">
          {t("nextjob.today.description")}
        </Text>
      </View>

      {data.length === 0 ? (
        <View className="border-border items-start gap-3 rounded-lg border border-dashed p-4">
          <Text className="font-semibold">{t("nextjob.today.empty")}</Text>
          <Text className="text-muted-foreground text-sm">
            {t("nextjob.today.emptyHint")}
          </Text>
          <Button
            variant="outline"
            size="sm"
            onPress={() => openDestination("jobs")}
          >
            <Text>{t("nextjob.today.emptyCta")}</Text>
          </Button>
        </View>
      ) : (
        <View className="border-border rounded-lg border">
          {data.map((action, index) => (
            <TodaySection
              key={action.kind}
              action={action}
              isFirst={index === 0}
              locale={i18n.language}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function TodaySection({
  action,
  isFirst,
  locale,
}: {
  readonly action: TodayAction;
  readonly isFirst: boolean;
  readonly locale: string;
}) {
  const { t } = useTranslation("dashboard");
  const destination = TODAY_DESTINATION[action.kind];
  const dateLabel = TODAY_DATE_LABEL[action.kind];
  const more = action.count - action.items.length;
  const title = t(`nextjob.today.actions.${action.kind}.title`);

  return (
    <View
      testID={`today-${action.kind}`}
      className={isFirst ? "gap-2 p-4" : "border-border gap-2 border-t p-4"}
    >
      <View className="flex-row items-center gap-2">
        <Text role="heading" aria-level={3} className="shrink font-semibold">
          {title}
        </Text>
        <View className="bg-muted rounded-full px-2 py-0.5">
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-medium"
          >
            {action.count}
          </Text>
        </View>
      </View>
      <Text className="text-muted-foreground text-sm">
        {t(`nextjob.today.actions.${action.kind}.hint`)}
      </Text>

      <View className="gap-0.5">
        {action.items.map((item) => {
          const day =
            dateLabel && item.at ? formatTodayDay(item.at, locale) : null;
          const dateText =
            dateLabel && day
              ? t(`nextjob.today.dates.${dateLabel}`, { date: day })
              : null;
          const label = [item.title, item.subtitle, dateText]
            .filter(Boolean)
            .join(", ");
          const content = (
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 py-1.5">
              <Text className="shrink text-sm">
                <Text className="text-sm font-medium">{item.title}</Text>
                {item.subtitle ? (
                  <Text className="text-muted-foreground text-sm">
                    {` · ${item.subtitle}`}
                  </Text>
                ) : null}
              </Text>
              {dateText ? (
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-muted-foreground text-xs"
                >
                  {dateText}
                </Text>
              ) : null}
            </View>
          );
          return destination ? (
            <Pressable
              key={item.id}
              role="link"
              aria-label={label}
              className="active:bg-muted rounded-md"
              onPress={() =>
                openDestination(
                  destination,
                  action.kind === "replyInvitation" ||
                    action.kind === "replyReminder"
                    ? item.id
                    : undefined,
                )
              }
            >
              {content}
            </Pressable>
          ) : (
            <View key={item.id}>{content}</View>
          );
        })}
        {more > 0 ? (
          <Text className="text-muted-foreground text-xs">
            {t("nextjob.today.more", { count: more })}
          </Text>
        ) : null}
      </View>

      {destination ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          aria-label={`${t(`nextjob.today.actions.${action.kind}.cta`)}: ${title}`}
          onPress={() => openDestination(destination)}
        >
          <Text>{t(`nextjob.today.actions.${action.kind}.cta`)}</Text>
        </Button>
      ) : null}
    </View>
  );
}
