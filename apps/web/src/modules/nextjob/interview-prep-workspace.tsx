"use client";

import dynamic from "next/dynamic";
import { parseAsBoolean, parseAsString } from "nuqs";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { track } from "@workspace/analytics-web";
import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui-web/accordion";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui-web/alert-dialog";
import { Badge } from "@workspace/ui-web/badge";
import { BlurFade } from "@workspace/ui-web/blur-fade";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Field, FieldDescription, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
} from "@workspace/ui-web/meter";
import { Progress } from "@workspace/ui-web/progress";
import { ScrollArea } from "@workspace/ui-web/scroll-area";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui-web/tabs";
import { Textarea } from "@workspace/ui-web/textarea";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

import { InlineNotice } from "./inline-notice";

import type {
  interviewRubricScoresSchema,
  interviewSessionItemSchema,
  interviewStoryItemSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

// recharts is a large client bundle: loaded on demand, with a skeleton.
const RubricChart = dynamic(
  () => import("./charts/rubric-chart").then((m) => m.RubricChart),
  {
    loading: () => <Skeleton className="h-40 w-full rounded-md" />,
  },
);

const QUESTION_CATEGORY_KEYS = {
  behavioral: "nextjob.interview.questions.behavioral",
  role: "nextjob.interview.questions.role",
  company: "nextjob.interview.questions.company",
} as const;

const QUESTION_DIFFICULTY_KEYS = {
  easy: "nextjob.interview.questions.difficultyEasy",
  medium: "nextjob.interview.questions.difficultyMedium",
  hard: "nextjob.interview.questions.difficultyHard",
} as const;

type InterviewStory = z.infer<typeof interviewStoryItemSchema>;
type InterviewSession = z.infer<typeof interviewSessionItemSchema>;
type RubricScores = z.infer<typeof interviewRubricScoresSchema>;
type QuestionCategory = "behavioral" | "role" | "company";
type QuestionDifficulty = "easy" | "medium" | "hard";

interface InterviewQuestion {
  readonly id: string;
  readonly text: string;
  readonly category: QuestionCategory;
  readonly difficulty: QuestionDifficulty;
}

interface StorySuggestion {
  readonly title: string;
  readonly situation: string;
  readonly task: string;
  readonly action: string;
  readonly result: string;
  readonly sourceClaimIds: string[];
}

interface UpcomingInterview {
  readonly applicationId: string;
  readonly roleTitle: string;
  readonly company: string;
  readonly interviewScheduledAt: string | null;
  readonly cv: {
    readonly documentId: string;
    readonly title: string;
    readonly source: "approved";
  } | null;
}

interface RubricFeedback {
  readonly scores: RubricScores;
  readonly aiFeedback: string | null;
}

interface ActiveMock {
  readonly session: InterviewSession;
  readonly lastFeedback: RubricFeedback | null;
}

interface StoryFormState {
  readonly title: string;
  readonly situation: string;
  readonly task: string;
  readonly action: string;
  readonly result: string;
  readonly sourceClaimIds: string[];
}

const EMPTY_STORY_FORM: StoryFormState = {
  title: "",
  situation: "",
  task: "",
  action: "",
  result: "",
  sourceClaimIds: [],
};

const SPEECH_LOCALES: Record<string, string> = {
  en: "en-US",
  ar: "ar-SA",
  es: "es-ES",
};

const QUESTION_CATEGORIES: QuestionCategory[] = [
  "behavioral",
  "role",
  "company",
];

type SpeechRecognitionResultItem = {
  readonly isFinal: boolean;
  [index: number]: { readonly transcript: string };
};

type SpeechRecognitionResultList = {
  readonly length: number;
  [index: number]: SpeechRecognitionResultItem;
};

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const getSpeechRecognitionCtor = (): SpeechRecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as Window &
    Partial<
      Record<
        "SpeechRecognition" | "webkitSpeechRecognition",
        SpeechRecognitionCtor
      >
    >;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const MicIcon = ({ className }: { readonly className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" x2="12" y1="19" y2="22" />
  </svg>
);

const formatDateTime = (isoDate: string, locale: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
};

const subscribeToNothing = () => () => {};
const getIsClient = () => true;
const getIsServer = () => false;

const getDifficultyBadgeVariant = (difficulty: QuestionDifficulty) =>
  difficulty === "hard" ? ("outline" as const) : ("secondary" as const);

const getAverageScore = (scores: RubricScores): number =>
  Math.round(
    (scores.starCompleteness + scores.specificity + scores.structure) / 3,
  );

const getStoryCompleteness = (story: {
  situation: string;
  task: string;
  action: string;
  result: string;
}): number => {
  const filled = [
    story.situation,
    story.task,
    story.action,
    story.result,
  ].filter((value) => value.trim().length > 0).length;
  return Math.round((filled / 4) * 100);
};

const RubricMeters = ({
  scores,
  heading,
}: {
  readonly scores: RubricScores;
  readonly heading: string;
}) => {
  const { t } = useTranslation("dashboard");
  const rows: Array<{ readonly label: string; readonly value: number }> = [
    {
      label: t("nextjob.interview.mock.starCompleteness"),
      value: scores.starCompleteness,
    },
    {
      label: t("nextjob.interview.mock.specificity"),
      value: scores.specificity,
    },
    {
      label: t("nextjob.interview.mock.structure"),
      value: scores.structure,
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <span className="text-foreground text-xs font-semibold">{heading}</span>
      {rows.map((row) => (
        <Meter key={row.label} value={row.value}>
          <div className="flex items-center justify-between gap-2">
            <MeterLabel className="text-xs">{row.label}</MeterLabel>
            <span className="text-foreground text-xs tabular-nums">
              {`${row.value}`}
            </span>
          </div>
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
      ))}
    </div>
  );
};

interface StoryCardProps {
  readonly story: InterviewStory;
  readonly index: number;
  readonly locale: string;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}

const StoryCard = ({
  story,
  index,
  locale,
  onEdit,
  onDelete,
}: StoryCardProps) => {
  const { t } = useTranslation("dashboard");
  const completeness = getStoryCompleteness(story);

  return (
    <BlurFade delay={Math.min(index * 0.04, 0.24)}>
      <Card className="flex h-full flex-col">
        <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle className="line-clamp-2 text-sm">
              {story.title}
            </CardTitle>
            <CardDescription className="text-xs tabular-nums">
              {formatDateTime(story.updatedAt, locale)}
            </CardDescription>
          </div>
          <CircularProgress
            value={completeness}
            size={40}
            strokeWidth={3.5}
            aria-label={t("nextjob.interview.stories.qualityAria", {
              value: completeness,
            })}
            progressClassName={
              completeness >= 100 ? "text-success" : "text-primary"
            }
            renderLabel={(v) => `${v}`}
          />
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col gap-2">
          <p className="text-muted-foreground line-clamp-3 text-xs leading-relaxed">
            {story.situation}
          </p>
        </CardContent>
        <div className="flex items-center justify-between gap-2 border-t px-4 py-3">
          <Button size="xs" variant="ghost" onClick={onEdit}>
            <Icons.Edit data-icon="inline-start" />
            <span>{t("nextjob.interview.stories.edit")}</span>
          </Button>
          <Button size="xs" variant="ghost" onClick={onDelete}>
            <Icons.Trash data-icon="inline-start" />
            <span>{t("nextjob.interview.stories.delete")}</span>
          </Button>
        </div>
      </Card>
    </BlurFade>
  );
};

interface UpcomingInterviewsProps {
  readonly interviews: UpcomingInterview[];
  readonly selectedApplicationId: string | null;
  readonly locale: string;
  readonly onSelect: (applicationId: string | null) => void;
}

const UpcomingInterviews = ({
  interviews,
  selectedApplicationId,
  locale,
  onSelect,
}: UpcomingInterviewsProps) => {
  const { t } = useTranslation("dashboard");
  // Interview times use the viewer's time zone, which the server cannot
  // know: format only on the client so hydration never mismatches.
  const isMounted = useSyncExternalStore(
    subscribeToNothing,
    getIsClient,
    getIsServer,
  );

  return (
    <section
      className="flex flex-col gap-2"
      aria-labelledby="upcoming-interviews-heading"
    >
      <h2 id="upcoming-interviews-heading" className="text-base font-semibold">
        {t("nextjob.interview.upcoming.title")}
      </h2>
      {interviews.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          {t("nextjob.interview.upcoming.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {interviews.map((interview) => {
            const isSelected =
              interview.applicationId === selectedApplicationId;
            return (
              <li key={interview.applicationId}>
                <Button
                  variant={isSelected ? "secondary" : "outline"}
                  className="h-auto w-full flex-col items-start gap-0.5 py-2 text-start sm:w-auto"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(interview.applicationId)}
                >
                  <span className="text-sm font-medium">
                    {t("nextjob.interview.upcoming.roleAtCompany", {
                      role: interview.roleTitle,
                      company: interview.company,
                    })}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {interview.interviewScheduledAt
                      ? isMounted
                        ? formatDateTime(interview.interviewScheduledAt, locale)
                        : " "
                      : t("nextjob.interview.upcoming.noDate")}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {interview.cv
                      ? t("nextjob.interview.upcoming.approvedCv", {
                          title: interview.cv.title,
                        })
                      : t("nextjob.interview.upcoming.noCv")}
                  </span>
                </Button>
              </li>
            );
          })}
          <li>
            <Button
              variant={selectedApplicationId === null ? "secondary" : "outline"}
              className="h-full w-full sm:w-auto"
              aria-pressed={selectedApplicationId === null}
              onClick={() => onSelect(null)}
            >
              {t("nextjob.interview.upcoming.general")}
            </Button>
          </li>
        </ul>
      )}
    </section>
  );
};

interface InterviewPrepWorkspaceProps {
  readonly initialStories: InterviewStory[];
  readonly initialSessions: InterviewSession[];
  readonly initialUpcoming: UpcomingInterview[];
  readonly locale: string;
}

export const InterviewPrepWorkspace = ({
  initialStories,
  initialSessions,
  initialUpcoming,
  locale,
}: InterviewPrepWorkspaceProps) => {
  const { t } = useTranslation("dashboard");
  const resolvedLocale = locale === "ar" || locale === "es" ? locale : "en";
  const speechLocale = SPEECH_LOCALES[resolvedLocale] ?? "en-US";

  const [stories, setStories] = useState<InterviewStory[]>(initialStories);
  const [sessions, setSessions] = useState<InterviewSession[]>(initialSessions);
  const [upcoming, setUpcoming] =
    useState<UpcomingInterview[]>(initialUpcoming);
  // Pre-select the soonest interview; null means general practice.
  const [selectedApplicationId, setSelectedApplicationId] = useState<
    string | null
  >(initialUpcoming[0]?.applicationId ?? null);
  const hasChosenTargetRef = useRef(false);
  const selectedInterview =
    upcoming.find((item) => item.applicationId === selectedApplicationId) ??
    null;

  const rubricMeans = useMemo(() => {
    const completed = sessions.filter(
      (session) => session.completedAt !== null,
    );
    if (completed.length === 0) return null;
    const totals = completed.reduce(
      (acc, session) => ({
        starCompleteness:
          acc.starCompleteness + session.rubricScores.starCompleteness,
        specificity: acc.specificity + session.rubricScores.specificity,
        structure: acc.structure + session.rubricScores.structure,
      }),
      { starCompleteness: 0, specificity: 0, structure: 0 },
    );
    return {
      starCompleteness: Math.round(totals.starCompleteness / completed.length),
      specificity: Math.round(totals.specificity / completed.length),
      structure: Math.round(totals.structure / completed.length),
    };
  }, [sessions]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Story dialog state
  const [isStoryDialogOpen, setIsStoryDialogOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<InterviewStory | null>(null);
  const [storyForm, setStoryForm] = useState<StoryFormState>(EMPTY_STORY_FORM);
  const [storyFormError, setStoryFormError] = useState<string | null>(null);
  const [isSavingStory, setIsSavingStory] = useState(false);
  const [deletingStory, setDeletingStory] = useState<InterviewStory | null>(
    null,
  );
  const [isDeletingStory, setIsDeletingStory] = useState(false);
  const [suggestions, setSuggestions] = useState<StorySuggestion[] | null>(
    null,
  );
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);

  // Question bank state
  const [questionBank, setQuestionBank] = useState<InterviewQuestion[] | null>(
    null,
  );
  const [isBankLoading, setIsBankLoading] = useState(true);
  const bankControllerRef = useRef<AbortController | null>(null);
  const [bankError, setBankError] = useState(false);
  const [practicedIds, setPracticedIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [activeCategory, setActiveCategory] =
    useState<QuestionCategory>("behavioral");

  // Mock session state
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<
    ReadonlySet<string>
  >(() => new Set<string>());
  const [activeMock, setActiveMock] = useState<ActiveMock | null>(null);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [answerDraft, setAnswerDraft] = useState("");
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const [isCompletingSession, setIsCompletingSession] = useState(false);

  // Voice input state
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [isVoiceSupported, setIsVoiceSupported] = useState(false);
  useEffect(() => {
    // Web Speech availability differs server/client; evaluate after mount to
    // avoid a hydration mismatch around the mic block.
    setIsVoiceSupported(getSpeechRecognitionCtor() !== null);
  }, []);
  const supportsVoiceInput = isVoiceSupported;

  const loadQuestionBank = (applicationId: string | null) => {
    // Only the latest load may write the bank (switching roles mid-load).
    bankControllerRef.current?.abort();
    const controller = new AbortController();
    bankControllerRef.current = controller;
    // Never let the previous role's questions start a session for this one.
    setQuestionBank(null);
    setSelectedQuestionIds(new Set<string>());
    setIsBankLoading(true);
    setBankError(false);
    const query = applicationId
      ? `?${new URLSearchParams({ applicationId }).toString()}`
      : "";
    fetch(`/api/nextjob/interview/questions${query}`, {
      // Deterministic GET is unmetered — page loads never hit the shared
      // AI rate limit (POST is the AI-augmented variant).
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("requestFailed");
        const data = (await res.json()) as { questions: InterviewQuestion[] };
        if (controller.signal.aborted) return null;
        // Question ids are regenerated per load; drop stale selections.
        setQuestionBank(data.questions);
        setPracticedIds(new Set<string>());
        setSelectedQuestionIds(new Set<string>());
        setActiveCategory(
          applicationId &&
            data.questions.some((question) => question.category === "role")
            ? "role"
            : "behavioral",
        );
        setBankError(false);
        return null;
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setBankError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsBankLoading(false);
      });
    return controller;
  };

  useEffect(() => {
    const controller = loadQuestionBank(selectedApplicationId);
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApplicationId]);

  const handleSelectTarget = (applicationId: string | null) => {
    hasChosenTargetRef.current = true;
    setSelectedApplicationId(applicationId);
  };

  // Cold-start hydration: refetch through the API once mounted so a fresh
  // server (pre-hydration in-memory store) never serves a permanently empty
  // workspace.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/nextjob/interview/stories", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as { stories: InterviewStory[] };
        if (!controller.signal.aborted) setStories(payload.stories);
        return null;
      })
      .catch(() => {
        // Keep RSC seed data on failure.
      });
    fetch("/api/nextjob/interview/sessions", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as { sessions: InterviewSession[] };
        if (!controller.signal.aborted) setSessions(payload.sessions);
        return null;
      })
      .catch(() => {
        // Keep RSC seed data on failure.
      });
    fetch("/api/nextjob/interview/upcoming", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as {
          interviews: UpcomingInterview[];
        };
        if (controller.signal.aborted) return null;
        setUpcoming(payload.interviews);
        setSelectedApplicationId((current) => {
          const isListed = payload.interviews.some(
            (item) => item.applicationId === current,
          );
          if (isListed) return current;
          // An explicit "general practice" choice stays; a role that left
          // the interview stage falls back to the soonest listed one.
          if (current === null && hasChosenTargetRef.current) return null;
          return payload.interviews[0]?.applicationId ?? null;
        });
        return null;
      })
      .catch(() => {
        // Keep RSC seed data on failure.
      });
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      speechRecognitionRef.current?.abort();
      speechRecognitionRef.current = null;
    };
  }, []);

  const stopListening = () => {
    speechRecognitionRef.current?.stop();
  };

  const toggleListening = () => {
    if (isListening) {
      stopListening();
      return;
    }
    const speechCtor = getSpeechRecognitionCtor();
    if (!speechCtor) return;

    speechRecognitionRef.current?.abort();
    const recognition = new speechCtor();
    recognition.lang = speechLocale;
    recognition.continuous = true;
    recognition.interimResults = true;
    // Instance guard: a stale instance's onend/onerror must not orphan a
    // newer recognition session assigned to the shared ref.
    const recognitionInstance = recognition;
    recognition.onresult = (event: {
      resultIndex: number;
      results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>;
    }) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result) continue;
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalText += `${transcript} `;
        } else {
          interim += transcript;
        }
      }
      if (finalText) {
        setAnswerDraft(
          (prev) => `${prev}${prev ? " " : ""}${finalText.trim()}`,
        );
      }
      setInterimTranscript(interim);
    };
    recognition.onend = () => {
      if (speechRecognitionRef.current !== recognitionInstance) return;
      setIsListening(false);
      setInterimTranscript("");
      speechRecognitionRef.current = null;
    };
    // Web Speech API exposes event handlers as properties, not EventTarget.
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    recognition.onerror = (event: { error: string }) => {
      if (speechRecognitionRef.current !== recognitionInstance) return;
      setIsListening(false);
      setInterimTranscript("");
      speechRecognitionRef.current = null;
      // Surface permission denial instead of silently flipping to idle.
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        setErrorBanner(t("nextjob.interview.mock.micDenied"));
      }
    };
    speechRecognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const openAddStoryDialog = () => {
    setEditingStory(null);
    setStoryForm(EMPTY_STORY_FORM);
    setStoryFormError(null);
    setSuggestions(null);
    setIsStoryDialogOpen(true);
  };

  const openEditStoryDialog = (story: InterviewStory) => {
    setEditingStory(story);
    setStoryForm({
      title: story.title,
      situation: story.situation,
      task: story.task,
      action: story.action,
      result: story.result,
      sourceClaimIds: story.sourceClaimIds,
    });
    setStoryFormError(null);
    setSuggestions(null);
    setIsStoryDialogOpen(true);
  };

  const handleLoadSuggestions = () => {
    setIsLoadingSuggestions(true);
    setStoryFormError(null);
    fetch("/api/nextjob/interview/suggestions", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("requestFailed");
        const data = (await res.json()) as { suggestions: StorySuggestion[] };
        setSuggestions(data.suggestions);
        return null;
      })
      .catch(() => {
        setStoryFormError(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsLoadingSuggestions(false);
      });
  };

  const handleUseSuggestion = (suggestion: StorySuggestion) => {
    setStoryForm({
      title: suggestion.title,
      situation: suggestion.situation,
      task: suggestion.task,
      action: suggestion.action,
      result: suggestion.result,
      sourceClaimIds: suggestion.sourceClaimIds,
    });
  };

  const handleSaveStory = () => {
    const form = storyForm;
    if (
      !form.title.trim() ||
      !form.situation.trim() ||
      !form.task.trim() ||
      !form.action.trim() ||
      !form.result.trim()
    ) {
      setStoryFormError(t("nextjob.interview.workspace.saveFailed"));
      return;
    }
    setIsSavingStory(true);
    setStoryFormError(null);
    fetch("/api/nextjob/interview/stories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(editingStory ? { id: editingStory.id } : {}),
        title: form.title.trim(),
        situation: form.situation.trim(),
        task: form.task.trim(),
        action: form.action.trim(),
        result: form.result.trim(),
        sourceClaimIds: form.sourceClaimIds,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setStoryFormError(t("nextjob.interview.workspace.saveFailed"));
          return;
        }
        const saved = (await res.json()) as InterviewStory;
        setStories((prev) => {
          const next = prev.filter((item) => item.id !== saved.id);
          return [saved, ...next];
        });
        track("story_saved", {
          storyId: saved.id,
          isEdit: editingStory !== null,
        });
        setIsStoryDialogOpen(false);
        setStatusBanner(t("nextjob.interview.workspace.storySaved"));
        return null;
      })
      .catch(() => {
        setStoryFormError(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsSavingStory(false);
      });
  };

  const handleDeleteStory = () => {
    if (!deletingStory) return;
    setIsDeletingStory(true);
    setErrorBanner(null);
    fetch(
      `/api/nextjob/interview/stories/${encodeURIComponent(deletingStory.id)}`,
      {
        method: "DELETE",
      },
    )
      .then(async (res) => {
        if (!res.ok) {
          setErrorBanner(t("nextjob.interview.workspace.deleteFailed"));
          return;
        }
        setStories((prev) =>
          prev.filter((item) => item.id !== deletingStory.id),
        );
        setDeletingStory(null);
        return null;
      })
      .catch(() => {
        setErrorBanner(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsDeletingStory(false);
      });
  };

  const togglePracticed = (questionId: string) => {
    setPracticedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  };

  const toggleSelectedQuestion = (questionId: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  };

  const refreshSessions = () =>
    fetch("/api/nextjob/interview/sessions", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as { sessions: InterviewSession[] };
        setSessions(data.sessions);
        return null;
      })
      .catch(() => {
        // History refresh is best-effort; the in-memory list stays intact.
      });

  const handleStartSession = () => {
    if (!questionBank || selectedQuestionIds.size === 0) return;
    const questions = questionBank
      .filter((question) => selectedQuestionIds.has(question.id))
      .map((question) => question.text);
    if (questions.length === 0) return;

    setIsStartingSession(true);
    setErrorBanner(null);
    fetch("/api/nextjob/interview/mock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questions,
        ...(selectedInterview
          ? {
              applicationId: selectedInterview.applicationId,
              jobTitle: selectedInterview.roleTitle,
            }
          : {}),
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setErrorBanner(t("nextjob.interview.mock.startFailed"));
          return;
        }
        const session = (await res.json()) as InterviewSession;
        setActiveMock({ session, lastFeedback: null });
        setAnswerDraft("");
        setInterimTranscript("");
        setSelectedQuestionIds(new Set<string>());
        return null;
      })
      .catch(() => {
        setErrorBanner(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsStartingSession(false);
      });
  };

  const currentQuestionText =
    activeMock &&
    activeMock.session.answers.length < activeMock.session.questions.length
      ? activeMock.session.questions[activeMock.session.answers.length]
      : null;

  const handleSubmitAnswer = () => {
    if (!activeMock || !currentQuestionText || !answerDraft.trim()) return;
    setIsSubmittingAnswer(true);
    setErrorBanner(null);
    stopListening();
    fetch("/api/nextjob/interview/mock/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: activeMock.session.id,
        question: currentQuestionText,
        answer: answerDraft.trim(),
        locale: resolvedLocale,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setErrorBanner(t("nextjob.interview.mock.answerFailed"));
          return;
        }
        const data = (await res.json()) as {
          session: InterviewSession;
          scores: RubricScores;
          aiFeedback: string | null;
        };
        setActiveMock({
          session: data.session,
          lastFeedback: { scores: data.scores, aiFeedback: data.aiFeedback },
        });
        setAnswerDraft("");
        return null;
      })
      .catch(() => {
        setErrorBanner(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsSubmittingAnswer(false);
      });
  };

  const handleNextQuestion = () => {
    setActiveMock((prev) => (prev ? { ...prev, lastFeedback: null } : prev));
    setAnswerDraft("");
    setInterimTranscript("");
  };

  const handleCompleteSession = () => {
    if (!activeMock) return;
    setIsCompletingSession(true);
    setErrorBanner(null);
    stopListening();
    fetch("/api/nextjob/interview/mock/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: activeMock.session.id }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setErrorBanner(t("nextjob.interview.mock.completeFailed"));
          return;
        }
        const completed = (await res.json()) as InterviewSession;
        setActiveMock(null);
        setAnswerDraft("");
        setInterimTranscript("");
        track("mock_session_completed", {
          sessionId: completed.id,
          answers: completed.answers.length,
        });
        setStatusBanner(t("nextjob.interview.mock.sessionComplete"));
        await refreshSessions();
        return null;
      })
      .catch(() => {
        setErrorBanner(t("nextjob.interview.workspace.networkError"));
      })
      .finally(() => {
        setIsCompletingSession(false);
      });
  };

  const categoryCounts: Record<QuestionCategory, number> = {
    behavioral: 0,
    role: 0,
    company: 0,
  };
  for (const question of questionBank ?? []) {
    categoryCounts[question.category] += 1;
  }
  const practicedProgress =
    questionBank && questionBank.length > 0
      ? Math.round((practicedIds.size / questionBank.length) * 100)
      : 0;

  const categoryQuestions = (questionBank ?? []).filter(
    (question) => question.category === activeCategory,
  );

  const mockSessionAnswers = activeMock?.session.answers.length ?? 0;
  const mockSessionTotal = activeMock?.session.questions.length ?? 0;
  const sessionPositionPercent =
    mockSessionTotal > 0
      ? Math.round((mockSessionAnswers / mockSessionTotal) * 100)
      : 0;
  const isSessionFinished =
    activeMock !== null &&
    mockSessionTotal > 0 &&
    mockSessionAnswers >= mockSessionTotal;

  return (
    <div className="flex w-full flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <DashboardHeaderTitle>
              {t("nextjob.interview.workspace.pageTitle")}
            </DashboardHeaderTitle>
            <Badge variant="secondary" className="tabular-nums">
              {stories.length}
            </Badge>
          </div>
          <DashboardHeaderDescription>
            {t("nextjob.interview.workspace.pageSubtitle")}
          </DashboardHeaderDescription>
        </div>

        <Button size="sm" onClick={openAddStoryDialog}>
          <Icons.Plus data-icon="inline-start" />
          <span>{t("nextjob.interview.stories.add")}</span>
        </Button>
      </DashboardHeader>

      <UpcomingInterviews
        interviews={upcoming}
        selectedApplicationId={selectedApplicationId}
        locale={resolvedLocale}
        onSelect={handleSelectTarget}
      />

      {errorBanner && (
        <InlineNotice
          tone="error"
          message={errorBanner}
          onDismiss={() => setErrorBanner(null)}
          dismissLabel={t("nextjob.interview.workspace.dismissError")}
        />
      )}

      {statusBanner && (
        <InlineNotice
          tone="success"
          message={statusBanner}
          onDismiss={() => setStatusBanner(null)}
          dismissLabel={t("nextjob.interview.workspace.dismiss")}
        />
      )}

      {/* STAR Stories */}
      <section
        className="flex flex-col gap-3"
        aria-labelledby="stories-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 id="stories-heading" className="text-base font-semibold">
              {t("nextjob.interview.stories.title")}
            </h2>
            <p className="text-muted-foreground text-xs">
              {t("nextjob.interview.stories.subtitle")}
            </p>
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={handleLoadSuggestions}
            disabled={isLoadingSuggestions}
          >
            {isLoadingSuggestions ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Icons.Sparkles data-icon="inline-start" />
            )}
            <span>
              {isLoadingSuggestions
                ? t("nextjob.interview.stories.suggesting")
                : t("nextjob.interview.stories.suggest")}
            </span>
          </Button>
        </div>

        {isLoadingSuggestions && (
          <Spinner className="text-muted-foreground size-4" />
        )}

        {suggestions !== null && suggestions.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                {t("nextjob.interview.stories.suggestTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {suggestions.map((suggestion, idx) => (
                <div
                  key={suggestion.sourceClaimIds[0] ?? idx}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2.5"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-xs font-medium">
                      {suggestion.title}
                    </span>
                    <span className="text-muted-foreground line-clamp-2 text-xs">
                      {suggestion.result}
                    </span>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      handleUseSuggestion(suggestion);
                      setIsStoryDialogOpen(true);
                      setEditingStory(null);
                    }}
                  >
                    {t("nextjob.interview.stories.useSuggestion")}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {suggestions !== null && suggestions.length === 0 && (
          <p className="text-muted-foreground text-xs">
            {t("nextjob.interview.stories.suggestEmpty")}
          </p>
        )}

        {stories.length === 0 ? (
          <Empty className="border py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icons.BookOpen />
              </EmptyMedia>
              <EmptyTitle>
                {t("nextjob.interview.stories.emptyTitle")}
              </EmptyTitle>
              <EmptyDescription>
                {t("nextjob.interview.stories.emptyDesc")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {stories.map((story, index) => (
              <StoryCard
                key={story.id}
                story={story}
                index={index}
                locale={resolvedLocale}
                onEdit={() => openEditStoryDialog(story)}
                onDelete={() => setDeletingStory(story)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Question Bank */}
      <section className="flex flex-col gap-3" aria-labelledby="bank-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 id="bank-heading" className="text-base font-semibold">
              {t("nextjob.interview.questions.title")}
            </h2>
            <p className="text-muted-foreground text-xs">
              {t("nextjob.interview.questions.subtitle")}
            </p>
          </div>
          {bankError && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => loadQuestionBank(selectedApplicationId)}
            >
              {isBankLoading ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Icons.Undo2 data-icon="inline-start" />
              )}
              <span>
                {isBankLoading
                  ? t("nextjob.interview.questions.generating")
                  : t("nextjob.interview.questions.generate")}
              </span>
            </Button>
          )}
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Tabs
                value={activeCategory}
                onValueChange={(value) => {
                  if (
                    value === "behavioral" ||
                    value === "role" ||
                    value === "company"
                  ) {
                    setActiveCategory(value);
                  }
                }}
              >
                <TabsList>
                  {QUESTION_CATEGORIES.map((category) => (
                    <TabsTrigger
                      key={category}
                      value={category}
                      className="gap-1.5 text-xs"
                    >
                      <span>{t(QUESTION_CATEGORY_KEYS[category])}</span>
                      <span className="font-mono text-xs tabular-nums opacity-75">
                        {categoryCounts[category]}
                      </span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>

              <span className="text-muted-foreground text-xs tabular-nums">
                {t("nextjob.interview.questions.practicedProgress", {
                  count: practicedIds.size,
                  total: questionBank?.length ?? 0,
                })}
              </span>
            </div>
            <Progress
              value={practicedProgress}
              aria-label={t("nextjob.interview.questions.practicedAria")}
            />
          </CardHeader>
          <CardContent>
            {isBankLoading && questionBank === null ? (
              <div className="flex items-center gap-2 py-6">
                <Spinner className="text-muted-foreground size-4" />
                <span className="text-muted-foreground text-xs">
                  {t("nextjob.interview.questions.loading")}
                </span>
              </div>
            ) : bankError && questionBank === null ? (
              <p className="text-muted-foreground py-6 text-center text-xs">
                {t("nextjob.interview.questions.loadFailed")}
              </p>
            ) : categoryQuestions.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-xs">
                {t("nextjob.interview.questions.empty")}
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {categoryQuestions.map((question) => {
                  const isPracticed = practicedIds.has(question.id);
                  return (
                    <li
                      key={question.id}
                      className="flex items-start justify-between gap-2 rounded-md px-2 py-1.5"
                    >
                      <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                        <Checkbox
                          checked={isPracticed}
                          onCheckedChange={() => togglePracticed(question.id)}
                          aria-label={`${t("nextjob.interview.questions.markPracticed")}: ${question.text}`}
                        />
                        <span
                          className={cn(
                            "text-xs leading-relaxed",
                            isPracticed && "text-muted-foreground line-through",
                          )}
                        >
                          {question.text}
                        </span>
                      </label>
                      <Badge
                        variant={getDifficultyBadgeVariant(question.difficulty)}
                        className="shrink-0 text-xs"
                      >
                        {t(QUESTION_DIFFICULTY_KEYS[question.difficulty])}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Mock Coach */}
      <section className="flex flex-col gap-3" aria-labelledby="mock-heading">
        <div className="flex flex-col">
          <h2 id="mock-heading" className="text-base font-semibold">
            {t("nextjob.interview.mock.title")}
          </h2>
          <p className="text-muted-foreground text-xs">
            {t("nextjob.interview.mock.subtitle")}
          </p>
        </div>

        {!activeMock ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                {t("nextjob.interview.mock.pickQuestions")}
              </CardTitle>
              <CardDescription aria-live="polite">
                {t("nextjob.interview.mock.selectQuestionsAria")}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {questionBank === null ? (
                <div className="flex items-center gap-2 py-4">
                  <Spinner className="text-muted-foreground size-4" />
                  <span className="text-muted-foreground text-xs">
                    {t("nextjob.interview.questions.loading")}
                  </span>
                </div>
              ) : (
                <ScrollArea className="max-h-64">
                  <ul className="flex flex-col gap-1 pe-2">
                    {questionBank.map((question) => {
                      const isSelected = selectedQuestionIds.has(question.id);
                      return (
                        <li key={question.id}>
                          <label className="hover:bg-accent/50 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() =>
                                toggleSelectedQuestion(question.id)
                              }
                              aria-label={question.text}
                            />
                            <span className="min-w-0 flex-1 text-xs leading-relaxed">
                              {question.text}
                            </span>
                            <Badge
                              variant={getDifficultyBadgeVariant(
                                question.difficulty,
                              )}
                              className="shrink-0 text-xs"
                            >
                              {t(QUESTION_DIFFICULTY_KEYS[question.difficulty])}
                            </Badge>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </ScrollArea>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs tabular-nums">
                  {selectedQuestionIds.size}
                </span>
                {/* Adding a story is the page's primary action. */}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    selectedQuestionIds.size === 0 ||
                    isStartingSession ||
                    isBankLoading
                  }
                  onClick={handleStartSession}
                >
                  {isStartingSession && <Spinner data-icon="inline-start" />}
                  <span>
                    {isStartingSession
                      ? t("nextjob.interview.mock.starting")
                      : t("nextjob.interview.mock.start")}
                  </span>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-col gap-2 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm">
                  {t("nextjob.interview.mock.questionProgress", {
                    current: Math.min(mockSessionAnswers + 1, mockSessionTotal),
                    total: mockSessionTotal,
                  })}
                </CardTitle>
                <Badge variant="secondary" className="tabular-nums">
                  {t("nextjob.interview.mock.answersRecorded", {
                    count: mockSessionAnswers,
                  })}
                </Badge>
              </div>
              <Progress
                value={sessionPositionPercent}
                aria-label={t("nextjob.interview.mock.questionProgress", {
                  current: Math.min(mockSessionAnswers + 1, mockSessionTotal),
                  total: mockSessionTotal,
                })}
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {isSessionFinished ? (
                <div className="flex flex-col items-center gap-3 py-6">
                  <Icons.CircleCheck className="text-success size-8" />
                  <span className="text-sm font-medium">
                    {t("nextjob.interview.mock.sessionComplete")}
                  </span>
                  {activeMock.session.answers.length > 0 && (
                    <RubricMeters
                      scores={activeMock.session.rubricScores}
                      heading={t("nextjob.interview.mock.finalScores")}
                    />
                  )}
                </div>
              ) : (
                <>
                  <p className="text-foreground text-sm leading-relaxed font-medium">
                    {currentQuestionText}
                  </p>

                  <Field>
                    <FieldLabel htmlFor="mock-answer-textarea">
                      {t("nextjob.interview.mock.yourAnswer")}
                    </FieldLabel>
                    <Textarea
                      id="mock-answer-textarea"
                      value={answerDraft}
                      onChange={(e) => setAnswerDraft(e.target.value)}
                      placeholder={t(
                        "nextjob.interview.mock.answerPlaceholder",
                      )}
                      rows={6}
                    />
                    {supportsVoiceInput && (
                      <FieldDescription className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="xs"
                          variant={isListening ? "default" : "outline"}
                          aria-pressed={isListening}
                          onClick={toggleListening}
                        >
                          <MicIcon className="size-3.5" />
                          <span>
                            {isListening
                              ? t("nextjob.interview.mock.micActive")
                              : t("nextjob.interview.mock.mic")}
                          </span>
                        </Button>
                        <span aria-live="polite" className="text-xs">
                          {isListening
                            ? `${t("nextjob.interview.mock.listening")}${interimTranscript ? ` ${interimTranscript}` : ""}`
                            : ""}
                        </span>
                      </FieldDescription>
                    )}
                    {!supportsVoiceInput && (
                      <FieldDescription className="sr-only">
                        {t("nextjob.interview.mock.micUnsupported")}
                      </FieldDescription>
                    )}
                  </Field>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground text-xs">
                      {t("nextjob.interview.mock.feedbackHeading")}
                    </span>
                    <Button
                      size="sm"
                      disabled={
                        !answerDraft.trim() ||
                        isSubmittingAnswer ||
                        isCompletingSession
                      }
                      onClick={handleSubmitAnswer}
                    >
                      {isSubmittingAnswer && (
                        <Spinner data-icon="inline-start" />
                      )}
                      <span>
                        {isSubmittingAnswer
                          ? t("nextjob.interview.mock.submitting")
                          : t("nextjob.interview.mock.submitAnswer")}
                      </span>
                    </Button>
                  </div>
                </>
              )}

              {activeMock.lastFeedback && !isSessionFinished && (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <RubricMeters
                    scores={activeMock.lastFeedback.scores}
                    heading={t("nextjob.interview.mock.feedbackHeading")}
                  />
                  {activeMock.lastFeedback.aiFeedback && (
                    <Trace>
                      <TraceLine>
                        <TraceIcon className="text-primary">
                          <Icons.Brain />
                        </TraceIcon>
                        <TraceTitle className="overflow-visible text-xs whitespace-normal">
                          <span className="text-muted-foreground me-1.5 text-xs font-semibold uppercase">
                            {t("nextjob.interview.mock.aiFeedbackHeading")}
                          </span>
                          {activeMock.lastFeedback.aiFeedback}
                        </TraceTitle>
                      </TraceLine>
                    </Trace>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {isSessionFinished ? (
                  <Button
                    size="sm"
                    disabled={isCompletingSession}
                    onClick={handleCompleteSession}
                  >
                    {isCompletingSession && (
                      <Spinner data-icon="inline-start" />
                    )}
                    <span>
                      {isCompletingSession
                        ? t("nextjob.interview.mock.finishing")
                        : t("nextjob.interview.mock.finishSession")}
                    </span>
                  </Button>
                ) : (
                  activeMock.lastFeedback && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleNextQuestion}
                    >
                      <span>{t("nextjob.interview.mock.nextQuestion")}</span>
                      <Icons.ArrowRight
                        data-icon="inline-end"
                        className="rtl:rotate-180"
                      />
                    </Button>
                  )
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Session History */}
      <div
        className={
          rubricMeans
            ? "grid grid-cols-1 gap-6 lg:grid-cols-3"
            : "flex flex-col"
        }
      >
        {rubricMeans ? <RubricChart scores={rubricMeans} /> : null}
        <section
          className={
            rubricMeans
              ? "flex flex-col gap-3 lg:col-span-2"
              : "flex flex-col gap-3"
          }
          aria-labelledby="history-heading"
        >
          <div className="flex flex-col">
            <h2 id="history-heading" className="text-base font-semibold">
              {t("nextjob.interview.history.title")}
            </h2>
          </div>

          {sessions.length === 0 ? (
            <Empty className="border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icons.ChartNoAxesGantt />
                </EmptyMedia>
                <EmptyTitle>
                  {t("nextjob.interview.history.emptyTitle")}
                </EmptyTitle>
                <EmptyDescription>
                  {t("nextjob.interview.history.emptyDesc")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Card>
              <CardContent className="pt-6">
                <div className="text-muted-foreground hidden gap-4 px-4 pb-1 text-xs font-medium sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto_auto]">
                  <span>{t("nextjob.interview.history.date")}</span>
                  <span>{t("nextjob.interview.history.role")}</span>
                  <span className="text-center">
                    {t("nextjob.interview.history.questions")}
                  </span>
                  <span className="text-end">
                    {t("nextjob.interview.history.avgScore")}
                  </span>
                </div>
                <Accordion>
                  {sessions.map((session) => {
                    const avgScore = getAverageScore(session.rubricScores);
                    return (
                      <AccordionItem key={session.id} value={session.id}>
                        <AccordionTrigger className="gap-3 py-3">
                          <span className="grid w-full grid-cols-2 items-center gap-2 text-start text-xs sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto_auto] sm:gap-4">
                            <span className="truncate tabular-nums">
                              {formatDateTime(
                                session.createdAt,
                                resolvedLocale,
                              )}
                            </span>
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="truncate">
                                {session.jobTitle ??
                                  t("nextjob.interview.history.inProgress")}
                              </span>
                              {session.completedAt === null && (
                                <Badge
                                  variant="outline"
                                  className="shrink-0 text-xs"
                                >
                                  {t("nextjob.interview.history.inProgress")}
                                </Badge>
                              )}
                            </span>
                            <span className="text-muted-foreground tabular-nums">
                              {session.questions.length}
                            </span>
                            <span className="text-muted-foreground tabular-nums sm:text-end">
                              {`${avgScore}`}
                            </span>
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="flex flex-col gap-3">
                          {session.answers.length === 0 ? (
                            <p className="text-muted-foreground text-xs">
                              {t("nextjob.interview.history.noAnswers")}
                            </p>
                          ) : (
                            <div className="flex flex-col gap-3">
                              <RubricMeters
                                scores={session.rubricScores}
                                heading={t(
                                  "nextjob.interview.mock.finalScores",
                                )}
                              />
                              <span className="text-foreground text-xs font-semibold">
                                {t("nextjob.interview.history.answersHeading")}
                              </span>
                              {session.answers.map((answer, idx) => (
                                <div
                                  key={idx}
                                  className="flex flex-col gap-1 rounded-md border p-2.5"
                                >
                                  <span className="text-xs font-medium">
                                    {answer.question}
                                  </span>
                                  <p className="text-muted-foreground text-xs leading-relaxed">
                                    {answer.answer}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              </CardContent>
            </Card>
          )}
        </section>
      </div>

      {/* Story Editor Dialog */}
      <Dialog
        open={isStoryDialogOpen}
        onOpenChange={(open) => {
          if (!open && !isSavingStory) {
            setIsStoryDialogOpen(false);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingStory
                ? t("nextjob.interview.stories.dialogEditTitle")
                : t("nextjob.interview.stories.dialogAddTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("nextjob.interview.stories.dialogDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="story-title">
                {t("nextjob.interview.stories.titleLabel")}
              </FieldLabel>
              <input
                id="story-title"
                className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 placeholder:text-muted-foreground flex h-10 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                value={storyForm.title}
                onChange={(e) =>
                  setStoryForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder={t("nextjob.interview.stories.titlePlaceholder")}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="story-situation">
                {t("nextjob.interview.stories.situationLabel")}
              </FieldLabel>
              <Textarea
                id="story-situation"
                value={storyForm.situation}
                onChange={(e) =>
                  setStoryForm((prev) => ({
                    ...prev,
                    situation: e.target.value,
                  }))
                }
                placeholder={t(
                  "nextjob.interview.stories.situationPlaceholder",
                )}
                rows={3}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="story-task">
                {t("nextjob.interview.stories.taskLabel")}
              </FieldLabel>
              <Textarea
                id="story-task"
                value={storyForm.task}
                onChange={(e) =>
                  setStoryForm((prev) => ({ ...prev, task: e.target.value }))
                }
                placeholder={t("nextjob.interview.stories.taskPlaceholder")}
                rows={3}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="story-action">
                {t("nextjob.interview.stories.actionLabel")}
              </FieldLabel>
              <Textarea
                id="story-action"
                value={storyForm.action}
                onChange={(e) =>
                  setStoryForm((prev) => ({ ...prev, action: e.target.value }))
                }
                placeholder={t("nextjob.interview.stories.actionPlaceholder")}
                rows={3}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="story-result">
                {t("nextjob.interview.stories.resultLabel")}
              </FieldLabel>
              <Textarea
                id="story-result"
                value={storyForm.result}
                onChange={(e) =>
                  setStoryForm((prev) => ({ ...prev, result: e.target.value }))
                }
                placeholder={t("nextjob.interview.stories.resultPlaceholder")}
                rows={3}
              />
              <FieldDescription>
                {t("nextjob.interview.stories.incompleteTooltip", {
                  filled: [
                    storyForm.situation,
                    storyForm.task,
                    storyForm.action,
                    storyForm.result,
                  ].filter((value) => value.trim().length > 0).length,
                })}
              </FieldDescription>
            </Field>

            {storyFormError && (
              <Alert variant="destructive" role="alert">
                <Icons.AlertCircle />
                <AlertDescription>{storyFormError}</AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              disabled={isSavingStory}
              onClick={() => setIsStoryDialogOpen(false)}
            >
              <span>{t("nextjob.interview.stories.cancel")}</span>
            </Button>
            <Button disabled={isSavingStory} onClick={handleSaveStory}>
              {isSavingStory && <Spinner data-icon="inline-start" />}
              <span>
                {isSavingStory
                  ? t("nextjob.interview.stories.saving")
                  : t("nextjob.interview.stories.save")}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Story Confirm */}
      <AlertDialog
        open={Boolean(deletingStory)}
        onOpenChange={(open) => {
          if (!open && !isDeletingStory) setDeletingStory(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("nextjob.interview.stories.deleteTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deletingStory
                ? t("nextjob.interview.stories.deleteDesc", {
                    title: deletingStory.title,
                  })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingStory}>
              {t("nextjob.interview.stories.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeletingStory}
              onClick={(event) => {
                event.preventDefault();
                handleDeleteStory();
              }}
            >
              {isDeletingStory && <Spinner data-icon="inline-start" />}
              <span>{t("nextjob.interview.stories.confirmDelete")}</span>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export const InterviewPrepWorkspaceSkeleton = () => (
  <div className="flex w-full flex-col gap-6">
    <div className="flex flex-wrap items-center justify-between gap-4 py-2">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-3.5 w-72" />
      </div>
      <Skeleton className="h-8 w-28" />
    </div>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-40 w-full rounded-xl" />
      ))}
    </div>
    <Skeleton className="h-64 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

// House parity: keep query parsers next to the workspace like find-jobs does.
export const interviewPrepQueryParsers = {
  story: parseAsString,
  suggestionsOpen: parseAsBoolean.withDefault(false),
};
