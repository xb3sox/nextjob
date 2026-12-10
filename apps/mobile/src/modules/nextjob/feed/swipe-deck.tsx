/* oxlint-disable react/immutability, eslint/no-unused-vars, react/capitalized-calls */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useTranslation } from "@workspace/i18n";
import { HttpStatusCode } from "@workspace/shared/constants";
import { Badge } from "@workspace/ui-mobile/badge";
import {
  BottomSheet,
  BottomSheetCloseTrigger,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetScrollView,
  BottomSheetTitle,
  useBottomSheet,
} from "@workspace/ui-mobile/bottom-sheet";
import { Button } from "@workspace/ui-mobile/button";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { useIsRTL } from "~/lib/providers/i18n";

import { JobCard } from "./job-card";

import type { Job } from "./job-card";

type SwipeAction = "pass" | "stage";

function formatSalary(
  min: number | null,
  max: number | null,
  currency: string | null,
  unknownCurrencyLabel: string,
): string | null {
  // Never invent a currency: keep the original figures and say it is unknown.
  const withUnit = (figures: string): string =>
    currency
      ? `${currency} ${figures}`
      : `${figures} (${unknownCurrencyLabel})`;
  if (min != null && max != null) {
    return withUnit(`${Math.round(min / 1000)}k – ${Math.round(max / 1000)}k`);
  }
  if (min != null) return withUnit(`${Math.round(min / 1000)}k+`);
  return null;
}

export function SwipeDeck() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const { width: screenWidth } = useWindowDimensions();
  // The stage button sits at the end edge: right in English, left in Arabic.
  // Cards fly toward the button for their action, and swipes follow suit.
  const STAGE_SIGN = useIsRTL() ? -1 : 1;
  const swipeThreshold = screenWidth * 0.25;

  /*
   * The deck snapshot decouples swiping from the live query cache: swipes and
   * staging advance over a stable array captured when the feed loads, so a
   * background refetch (e.g. after staging) can never reorder unseen jobs or
   * desync `currentIndex`. The snapshot is refreshed only while the user is
   * still on the first card (or the deck ran out and was restarted).
   */
  // One state for the deck and its position, so every update (swipes,
  // refreshes, restoring a failed stage) works on the latest pair.
  const [{ deck, currentIndex }, setDeckState] = useState<DeckState>({
    deck: [],
    currentIndex: 0,
  });
  const [renderedJobs, setRenderedJobs] = useState<Job[] | undefined>(
    undefined,
  );

  const stageMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const res = await api.nextjob.applications.prepare.$post({
        json: { jobId },
      });
      if (!res.ok) {
        throw new Error(
          res.status === HttpStatusCode.PAYMENT_REQUIRED
            ? t("nextjob.dashboard.paymentRequired")
            : // Tailoring needs at least one verified claim to draw from.
              res.status === HttpStatusCode.UNPROCESSABLE_ENTITY
              ? t("nextjob.dashboard.verifiedClaimRequired")
              : t("nextjob.dashboard.actionFailed"),
        );
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "applications", "list"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["nextjob", "today"],
      });
    },
    // The card left the deck when the swipe finished, before the request
    // failed. Put it back on top so the job is not lost. (onSettled, not
    // onError: a hook-level onError would replace the app-wide error alert.)
    // A functional update: an older request in flight still sees the
    // latest deck, not the one from when it started.
    onSettled: (_data, error, jobId) => {
      if (!error) return;
      setDeckState((state) => restoreCard(state, jobId));
    },
  });

  const {
    data: jobs,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["nextjob", "jobs", "feed"],
    queryFn: async (): Promise<Job[]> => {
      const res = await api.nextjob.jobs.$get({ query: {} });
      if (!res.ok) {
        throw new Error("Failed to load job feed");
      }
      const json = await res.json();
      return json.jobs.map((job) => ({
        id: job.id,
        company: job.company,
        title: job.title,
        salary: formatSalary(
          job.salaryMin,
          job.salaryMax,
          job.salaryCurrency,
          t("nextjob.dashboard.currencyUnknown"),
        ),
        sourceUrl:
          job.lastVerifiedAt && job.sourceUrl.startsWith("https://")
            ? job.sourceUrl
            : undefined,
        sourceName: job.sourceName,
        location: job.location,
        workMode: job.workMode,
        matchScore: job.overallScore,
        matchRating: job.match.rating,
        vetoReason: job.match.reasons.find(
          (reason) =>
            reason.kind === "blocker" || reason.kind === "deal_breaker",
        )?.text,
        trustScore: job.fitAnalysis.credibility.trustScore,
        fitAnalysis: {
          whyMatches: job.fitAnalysis.whyMatches,
          requirementsMet: job.fitAnalysis.requirementsMet,
          missingRequired: job.fitAnalysis.missingRequired,
          credibilitySource: job.fitAnalysis.credibility.sourceName,
          applicationSteps: job.fitAnalysis.applicationProcess.steps,
        },
      }));
    },
  });

  const [inspectedJob, setInspectedJob] = useState<Job | null>(null);
  const { ref: fitSheetRef, open: openFitSheet } = useBottomSheet();

  if (jobs !== renderedJobs) {
    setRenderedJobs(jobs);
    if (jobs && (currentIndex === 0 || deck.length === 0)) {
      setDeckState((state) => ({ ...state, deck: jobs }));
    }
  }

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const handleSwipeComplete = (action: SwipeAction) => {
    const swiped = deck[currentIndex];
    if (action === "stage" && swiped) {
      stageMutation.mutate(swiped.id);
    }
    setDeckState((state) => ({
      ...state,
      currentIndex: state.currentIndex + 1,
    }));
    translateX.value = 0;
    translateY.value = 0;
  };

  const flyOut = (action: SwipeAction) => {
    translateX.value = withSpring(
      (action === "stage" ? STAGE_SIGN : -STAGE_SIGN) * screenWidth * 1.5,
      {},
      (finished) => {
        if (finished) {
          runOnJS(handleSwipeComplete)(action);
        }
      },
    );
  };

  const handleInspectFit = (job: Job) => {
    setInspectedJob(job);
    openFitSheet();
  };

  const panGesture = Gesture.Pan()
    .onBegin(() => {
      "worklet";
      startX.value = translateX.value;
      startY.value = translateY.value;
    })
    .onUpdate((event) => {
      "worklet";
      translateX.value = startX.value + event.translationX;
      translateY.value = startY.value + event.translationY;
    })
    .onEnd((event) => {
      "worklet";
      // Positive when the card moves toward the stage button.
      const towardStage = event.translationX * STAGE_SIGN;
      if (towardStage > swipeThreshold) {
        translateX.value = withSpring(
          STAGE_SIGN * screenWidth * 1.5,
          {},
          (finished) => {
            if (finished) {
              runOnJS(handleSwipeComplete)("stage");
            }
          },
        );
      } else if (towardStage < -swipeThreshold) {
        translateX.value = withSpring(
          -STAGE_SIGN * screenWidth * 1.5,
          {},
          (finished) => {
            if (finished) {
              runOnJS(handleSwipeComplete)("pass");
            }
          },
        );
      } else {
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
      }
    });

  const cardStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-screenWidth / 2, 0, screenWidth / 2],
      [-10, 0, 10],
      "clamp",
    );

    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotate}deg` },
      ],
    };
  });

  const nextCardStyle = useAnimatedStyle(() => {
    const scale = interpolate(
      Math.abs(translateX.value),
      [0, screenWidth / 2],
      [0.9, 1],
      "clamp",
    );

    return {
      transform: [{ scale }],
    };
  });

  if (isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <Spinner />
      </View>
    );
  }

  if (isError) {
    return (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Text className="text-center text-2xl font-bold">
          {t("nextjob.dashboard.feedErrorTitle")}
        </Text>
        <Text className="text-muted-foreground text-center">
          {t("nextjob.dashboard.feedErrorDescription")}
        </Text>
        <Button variant="outline" onPress={() => void refetch()}>
          <Text>{t("nextjob.dashboard.retry")}</Text>
        </Button>
      </View>
    );
  }

  if (deck.length === 0 || currentIndex >= deck.length) {
    return (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Text className="text-center text-2xl font-bold">
          {t("nextjob.dashboard.feedEmptyTitle")}
        </Text>
        <Text className="text-muted-foreground text-center">
          {t("nextjob.dashboard.feedEmptyDescription")}
        </Text>
        <Button
          variant="outline"
          onPress={() => {
            setDeckState((state) => ({
              deck: jobs ?? state.deck,
              currentIndex: 0,
            }));
            if (jobs) {
              setRenderedJobs(jobs);
            }
          }}
        >
          <Text>{t("nextjob.dashboard.feedEmptyCta")}</Text>
        </Button>
      </View>
    );
  }

  const currentJob = deck[currentIndex];
  const nextJob =
    currentIndex < deck.length - 1 ? deck[currentIndex + 1] : undefined;

  return (
    // The sheet root is a plain View: it must fill the screen, or the deck
    // has no height to centre in and the cards spill over the header.
    <BottomSheet className="flex-1">
      <View className="flex-1 gap-6 p-4">
        {/* The next card sits exactly under the current one. */}
        <View className="flex-1 items-center justify-center">
          {nextJob && (
            <Animated.View
              style={[{ position: "absolute", width: "100%" }, nextCardStyle]}
            >
              <JobCard job={nextJob} />
            </Animated.View>
          )}

          {currentJob && (
            <GestureDetector gesture={panGesture}>
              <Animated.View style={[{ width: "100%" }, cardStyle]}>
                <JobCard job={currentJob} onInspectFit={handleInspectFit} />
              </Animated.View>
            </GestureDetector>
          )}
        </View>

        <View className="w-full flex-row justify-between px-8">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("nextjob.dashboard.pass")}
            disabled={stageMutation.isPending}
            onPress={() => flyOut("pass")}
            className="items-center"
          >
            <View className="border-destructive bg-destructive/10 h-16 w-16 items-center justify-center rounded-full border-2">
              <Text className="text-destructive text-xl font-bold">✕</Text>
            </View>
            <Text className="text-muted-foreground mt-2 font-medium">
              {t("nextjob.dashboard.pass")}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("nextjob.dashboard.stageDraft")}
            disabled={stageMutation.isPending}
            onPress={() => flyOut("stage")}
            className="items-center"
          >
            <View className="border-success bg-success/10 h-16 w-16 items-center justify-center rounded-full border-2">
              <Text className="text-success text-xl font-bold">✓</Text>
            </View>
            <Text className="text-muted-foreground mt-2 font-medium">
              {t("nextjob.dashboard.stageDraft")}
            </Text>
          </Pressable>
        </View>
      </View>

      <BottomSheetContent ref={fitSheetRef} name="job-fit-inspector">
        <BottomSheetScrollView>
          <BottomSheetHeader>
            <BottomSheetTitle>
              {inspectedJob?.title ?? t("nextjob.dashboard.fitBreakdown")}
            </BottomSheetTitle>
            <BottomSheetDescription>
              {inspectedJob?.company} ·{" "}
              {inspectedJob?.fitAnalysis?.credibilitySource ??
                t("nextjob.dashboard.verifiedSource")}
            </BottomSheetDescription>
          </BottomSheetHeader>

          <View className="mt-4 gap-4 pb-4">
            <View className="gap-1.5">
              <Text className="text-sm font-semibold">
                {t("nextjob.dashboard.whyYouMatch")}
              </Text>
              {(inspectedJob?.fitAnalysis?.whyMatches ?? []).map((reason) => (
                <Text key={reason} className="text-muted-foreground text-sm">
                  • {reason}
                </Text>
              ))}
            </View>

            <View className="gap-1.5">
              <Text className="text-sm font-semibold">
                {t("nextjob.dashboard.requirementsMet")}
              </Text>
              <View className="flex-row flex-wrap gap-1.5">
                {(inspectedJob?.fitAnalysis?.requirementsMet ?? []).map(
                  (req) => (
                    <Badge key={req} variant="secondary">
                      <Text className="text-xs">{req}</Text>
                    </Badge>
                  ),
                )}
              </View>
            </View>

            {(inspectedJob?.fitAnalysis?.missingRequired?.length ?? 0) > 0 && (
              <View className="gap-1.5">
                <Text className="text-sm font-semibold">
                  {t("nextjob.dashboard.missingRequirements")}
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {(inspectedJob?.fitAnalysis?.missingRequired ?? []).map(
                    (req) => (
                      <Badge key={req} variant="outline">
                        <Text className="text-xs">{req}</Text>
                      </Badge>
                    ),
                  )}
                </View>
              </View>
            )}

            <View className="gap-1.5">
              <Text className="text-sm font-semibold">
                {t("nextjob.dashboard.submissionSteps")}
              </Text>
              {(inspectedJob?.fitAnalysis?.applicationSteps ?? []).map(
                (step, index) => (
                  <Text
                    key={step}
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-muted-foreground text-sm"
                  >
                    {index + 1}. {step}
                  </Text>
                ),
              )}
            </View>

            <BottomSheetCloseTrigger asChild>
              <Button variant="outline" className="mt-2">
                <Text>{t("nextjob.dashboard.close")}</Text>
              </Button>
            </BottomSheetCloseTrigger>
          </View>
        </BottomSheetScrollView>
      </BottomSheetContent>
    </BottomSheet>
  );
}

/**
 * Moves a job whose stage request failed back to the top of the deck. Only
 * jobs already swiped away (before the current card) move.
 */
const restoreCard = (state: DeckState, jobId: string): DeckState => {
  const from = state.deck.findIndex((job) => job.id === jobId);
  if (from < 0 || from >= state.currentIndex) return state;
  const deck = [...state.deck];
  const [job] = deck.splice(from, 1);
  if (!job) return state;
  const currentIndex = state.currentIndex - 1;
  deck.splice(currentIndex, 0, job);
  return { deck, currentIndex };
};

interface DeckState {
  deck: Job[];
  currentIndex: number;
}
