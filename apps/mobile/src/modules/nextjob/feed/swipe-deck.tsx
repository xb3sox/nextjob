/* oxlint-disable react/immutability, eslint/no-unused-vars, react/capitalized-calls */
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";

import { JobCard } from "./job-card";

import type { Job } from "./job-card";

const MOCK_JOBS: Job[] = [
  {
    id: "mock-1",
    company: "Stripe",
    logo: "https://ui-avatars.com/api/?name=Stripe&background=0f172a&color=ffffff",
    title: "Senior Full-Stack Engineer",
    salary: "$185k - $220k",
    location: "Remote, US",
    workMode: "remote",
    matchScore: 95,
    fitAnalysis: {
      whyMatches: [
        "Matches TypeScript, Next.js, and distributed API experience.",
      ],
      requirementsMet: ["6+ yrs TypeScript", "Production React & SQL"],
      missingRequired: [],
      credibilitySource: "Greenhouse Verified",
      applicationSteps: [
        "Tailor verified experience bullets",
        "Stage for your manual approval",
      ],
    },
  },
  {
    id: "mock-2",
    company: "Vercel",
    logo: "https://ui-avatars.com/api/?name=Vercel&background=065f46&color=ffffff",
    title: "Staff Frontend Platform Engineer",
    salary: "$195k - $235k",
    location: "San Francisco / Remote",
    workMode: "hybrid",
    matchScore: 91,
    fitAnalysis: {
      whyMatches: ["Strong alignment with Next.js App Router & performance."],
      requirementsMet: ["React Server Components", "Monorepo architecture"],
      missingRequired: [],
      credibilitySource: "Ashby Direct",
      applicationSteps: [
        "Review claim citations",
        "Inspect visual diff before submit",
      ],
    },
  },
  {
    id: "mock-3",
    company: "Linear",
    logo: "https://ui-avatars.com/api/?name=Linear&background=1e293b&color=ffffff",
    title: "Product Engineer",
    salary: "$170k - $205k",
    location: "Remote",
    workMode: "remote",
    matchScore: 87,
    fitAnalysis: {
      whyMatches: ["High craft UI engineering and TypeScript rigor."],
      requirementsMet: ["Design systems", "Client state synchronization"],
      missingRequired: [],
      credibilitySource: "Lever Direct",
      applicationSteps: ["Generate draft", "Approve before submission"],
    },
  },
];

function formatSalary(
  min: number | null,
  max: number | null,
  currency: string | null,
): string {
  const unit = currency ?? "USD";
  if (min && max) {
    return `${unit} ${Math.round(min / 1000)}k – ${Math.round(max / 1000)}k`;
  }
  if (min) return `${unit} ${Math.round(min / 1000)}k+`;
  return "Compensation Listed";
}

export function SwipeDeck() {
  const queryClient = useQueryClient();
  const { width: screenWidth } = useWindowDimensions();
  const swipeThreshold = screenWidth * 0.25;

  const stageJobOnRightSwipe = (jobId: string) => {
    void api.nextjob.applications.prepare
      .$post({ json: { jobId } })
      .then((res) => {
        if (!res.ok) return;
        return Promise.all([
          queryClient.invalidateQueries({
            queryKey: ["nextjob", "applications", "list"],
          }),
          queryClient.invalidateQueries({
            queryKey: ["nextjob", "today"],
          }),
        ]);
      })
      .catch(() => undefined);
  };

  const { data: jobs } = useQuery({
    queryKey: ["nextjob", "jobs", "feed"],
    queryFn: async (): Promise<Job[]> => {
      try {
        const res = await api.nextjob.jobs.$get({ query: {} });
        if (!res.ok) return MOCK_JOBS;
        const json = await res.json();
        return json.jobs.map((job) => ({
          id: job.id,
          company: job.company,
          logo: `https://ui-avatars.com/api/?name=${encodeURIComponent(job.company)}&background=0f172a&color=ffffff`,
          title: job.title,
          salary: formatSalary(
            job.salaryMin,
            job.salaryMax,
            job.salaryCurrency,
          ),
          location: job.location,
          workMode: job.workMode,
          matchScore: job.overallScore,
          fitAnalysis: {
            whyMatches: job.fitAnalysis.whyMatches,
            requirementsMet: job.fitAnalysis.requirementsMet,
            missingRequired: job.fitAnalysis.missingRequired,
            credibilitySource: job.fitAnalysis.credibility.sourceName,
            applicationSteps: job.fitAnalysis.applicationProcess.steps,
          },
        }));
      } catch {
        return MOCK_JOBS;
      }
    },
    initialData: MOCK_JOBS,
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [inspectedJob, setInspectedJob] = useState<Job | null>(null);
  const { ref: fitSheetRef, open: openFitSheet } = useBottomSheet();

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const handleSwipeComplete = (direction: "left" | "right") => {
    const swiped = jobs[currentIndex];
    if (direction === "right" && swiped && !swiped.id.startsWith("mock-")) {
      stageJobOnRightSwipe(swiped.id);
    }
    setCurrentIndex((prev) => prev + 1);
    translateX.value = 0;
    translateY.value = 0;
  };

  const triggerSwipe = (direction: "left" | "right") => {
    translateX.value = withSpring(
      direction === "right" ? screenWidth * 1.5 : -screenWidth * 1.5,
      {},
      () => {
        runOnJS(handleSwipeComplete)(direction);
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
      if (event.translationX > swipeThreshold) {
        translateX.value = withSpring(screenWidth * 1.5, {}, () => {
          runOnJS(handleSwipeComplete)("right");
        });
      } else if (event.translationX < -swipeThreshold) {
        translateX.value = withSpring(-screenWidth * 1.5, {}, () => {
          runOnJS(handleSwipeComplete)("left");
        });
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

  if (currentIndex >= jobs.length) {
    return (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Text className="text-center text-2xl font-bold">All caught up</Text>
        <Text className="text-muted-foreground text-center">
          Right swipes stage drafts under Applications for your final approval.
        </Text>
        <Button variant="outline" onPress={() => setCurrentIndex(0)}>
          <Text>Review Feed Again</Text>
        </Button>
      </View>
    );
  }

  const currentJob = jobs[currentIndex];
  const nextJob =
    currentIndex < jobs.length - 1 ? jobs[currentIndex + 1] : undefined;

  return (
    <BottomSheet>
      <View className="flex-1 items-center justify-center p-4">
        {nextJob && (
          <Animated.View
            style={[
              { position: "absolute", width: "100%", paddingHorizontal: 16 },
              nextCardStyle,
            ]}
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

        <View className="mt-10 w-full flex-row justify-between px-8">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pass job"
            onPress={() => triggerSwipe("left")}
            className="items-center"
          >
            <View className="h-16 w-16 items-center justify-center rounded-full border-2 border-red-500 bg-red-500/10">
              <Text className="text-xl font-bold text-red-500">✕</Text>
            </View>
            <Text className="text-muted-foreground mt-2 font-medium">Pass</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Queue job for approval"
            onPress={() => triggerSwipe("right")}
            className="items-center"
          >
            <View className="h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-500 bg-emerald-500/10">
              <Text className="text-xl font-bold text-emerald-600">✓</Text>
            </View>
            <Text className="text-muted-foreground mt-2 font-medium">
              Stage Draft
            </Text>
          </Pressable>
        </View>
      </View>

      <BottomSheetContent ref={fitSheetRef} name="job-fit-inspector">
        <BottomSheetScrollView>
          <BottomSheetHeader>
            <BottomSheetTitle>
              {inspectedJob?.title ?? "Role Fit Breakdown"}
            </BottomSheetTitle>
            <BottomSheetDescription>
              {inspectedJob?.company} ·{" "}
              {inspectedJob?.fitAnalysis?.credibilitySource ??
                "Verified Source"}
            </BottomSheetDescription>
          </BottomSheetHeader>

          <View className="mt-4 gap-4 pb-4">
            <View className="gap-1.5">
              <Text className="text-sm font-semibold">Why You Match</Text>
              {(inspectedJob?.fitAnalysis?.whyMatches ?? []).map((reason) => (
                <Text key={reason} className="text-muted-foreground text-sm">
                  • {reason}
                </Text>
              ))}
            </View>

            <View className="gap-1.5">
              <Text className="text-sm font-semibold">Requirements Met</Text>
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
                  Missing Requirements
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
                Human-Gated Submission Steps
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
                <Text>Close</Text>
              </Button>
            </BottomSheetCloseTrigger>
          </View>
        </BottomSheetScrollView>
      </BottomSheetContent>
    </BottomSheet>
  );
}
