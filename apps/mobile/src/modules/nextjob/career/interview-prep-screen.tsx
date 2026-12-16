import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { ScrollView } from "~/modules/common/styled";

import { PrepRow, PrepSection } from "./prep-section";
import { averageRubricScore, storyFilledParts } from "./prep-summary";

const PREFIX = "nextjob.interview";

const formatDay = (iso: string, locale: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

/**
 * Interview prep on mobile (#365): the candidate's STAR stories and mock
 * session history, read from the same endpoints as the web. Writing
 * stories and running a mock session stay on the web for now.
 */
export function InterviewPrepScreen() {
  const { t, i18n } = useTranslation("dashboard");

  const stories = useQuery({
    queryKey: ["nextjob", "interview", "stories"],
    queryFn: async () => {
      const res = await api.nextjob.interview.stories.$get();
      if (!res.ok) throw new Error("Failed to load stories");
      return (await res.json()).stories;
    },
  });
  const sessions = useQuery({
    queryKey: ["nextjob", "interview", "sessions"],
    queryFn: async () => {
      const res = await api.nextjob.interview.sessions.$get();
      if (!res.ok) throw new Error("Failed to load sessions");
      return (await res.json()).sessions;
    },
  });

  return (
    <ScrollView
      className="bg-background"
      contentContainerClassName="gap-8 px-6 py-6"
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-muted-foreground">
        {t(`${PREFIX}.workspace.pageSubtitle`)}
      </Text>

      <PrepSection
        title={t(`${PREFIX}.stories.title`)}
        subtitle={t(`${PREFIX}.stories.subtitle`)}
        isPending={stories.isPending}
        isError={stories.isError}
        onRetry={() => void stories.refetch()}
        loadFailed={t(`${PREFIX}.workspace.loadFailed`)}
        isEmpty={stories.data?.length === 0}
        emptyTitle={t(`${PREFIX}.stories.emptyTitle`)}
        emptyDesc={t(`${PREFIX}.stories.emptyDesc`)}
      >
        {stories.data?.map((story, index) => {
          const filled = storyFilledParts(story);
          return (
            <PrepRow key={story.id} isFirst={index === 0}>
              <Text className="font-medium">{story.title}</Text>
              <Text numberOfLines={2} className="text-muted-foreground text-sm">
                {story.result || story.situation}
              </Text>
              {filled < 4 ? (
                <Text className="text-muted-foreground text-xs">
                  {t(`${PREFIX}.stories.incompleteTooltip`, { filled })}
                </Text>
              ) : null}
            </PrepRow>
          );
        })}
      </PrepSection>

      <PrepSection
        title={t(`${PREFIX}.history.title`)}
        isPending={sessions.isPending}
        isError={sessions.isError}
        onRetry={() => void sessions.refetch()}
        loadFailed={t(`${PREFIX}.workspace.loadFailed`)}
        isEmpty={sessions.data?.length === 0}
        emptyTitle={t(`${PREFIX}.history.emptyTitle`)}
        emptyDesc={t(`${PREFIX}.history.emptyDesc`)}
      >
        {sessions.data?.map((session, index) => (
          <PrepRow key={session.id} isFirst={index === 0}>
            <View className="flex-row items-baseline justify-between gap-3">
              <Text
                className="shrink font-medium"
                accessibilityLabel={
                  session.jobTitle ?? t("nextjob.mobile.a11y.untitled")
                }
              >
                {session.jobTitle ?? "—"}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-muted-foreground text-xs"
              >
                {formatDay(
                  session.completedAt ?? session.createdAt,
                  i18n.language,
                )}
              </Text>
            </View>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-muted-foreground text-sm"
            >
              {session.completedAt
                ? `${t(`${PREFIX}.history.avgScore`)}: ${averageRubricScore(session.rubricScores)} · ${t(`${PREFIX}.history.questions`)}: ${session.questions.length}`
                : t(`${PREFIX}.history.inProgress`)}
            </Text>
          </PrepRow>
        ))}
      </PrepSection>
    </ScrollView>
  );
}
