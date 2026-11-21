import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Separator } from "@workspace/ui-web/separator";
import { Spinner } from "@workspace/ui-web/spinner";
import { Switch } from "@workspace/ui-web/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";

import { getApiBaseUrl } from "~/config/app";
import { extensionFetch } from "~/lib/api/fetch";

interface BundleProfile {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  location: string;
  currentCompany: string;
  currentTitle: string;
  summary: string;
}

interface ReusableAnswer {
  id: string;
  questionCategory: string;
  questionPattern: string;
  verifiedAnswer: string;
  isApprovedForReuse: boolean;
}

interface PolicyPreviewItem {
  field: {
    key: string;
    label?: string;
  };
  effectiveClassification: {
    riskLevel: string;
    action: string;
    requiresUserApproval: boolean;
    canAutoFill: boolean;
  };
}

interface AutofillBundle {
  profile: BundleProfile;
  automationPaused: boolean;
  automationMode: "review_first" | "auto_apply";
  requireApprovalBeforeSubmit: boolean;
  workAuthorizationCountries: string[];
  requiresSponsorship: boolean;
  reusableAnswers: ReusableAnswer[];
  policyPreview: PolicyPreviewItem[];
}

interface ApplicationItem {
  id: string;
  roleTitle: string;
  company: string;
  sourceUrl: string;
  uiStatus: string;
  uncertaintyReason: string | null;
  updatedAt: string;
  receipt: {
    receiptHash: string;
  } | null;
}

const PREFIX = "nextjob.extension.sidepanel";

/** Policy action -> the popup's translated action label. */
const POLICY_ACTION_KEYS: Partial<
  Record<string, "autoFill" | "approval" | "userOnly" | "blocked">
> = {
  auto_fill: "autoFill",
  suggest_and_review: "approval",
  user_only_input: "userOnly",
  block: "blocked",
};

/** "Submission Uncertain" -> "submissionUncertain", the web app's key. */
const statusKey = (uiStatus: string): string =>
  uiStatus
    .split(/\s+/)
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`,
    )
    .join("");

async function loadAutofillBundle(): Promise<AutofillBundle | null> {
  try {
    const response = await extensionFetch(
      "/api/nextjob/extension/autofill-bundle",
    );
    if (!response.ok) return null;
    return (await response.json()) as AutofillBundle;
  } catch {
    return null;
  }
}

async function loadApplications(): Promise<ApplicationItem[]> {
  try {
    const response = await extensionFetch("/api/nextjob/applications");
    if (!response.ok) return [];
    const data = (await response.json()) as {
      applications?: ApplicationItem[];
    };
    return data.applications ?? [];
  } catch {
    return [];
  }
}

const selectMatchApplication = (
  applications: ApplicationItem[],
): ApplicationItem | null =>
  applications.find((item) => item.uiStatus === "Needs Approval") ??
  applications.find((item) => item.uiStatus === "Ready") ??
  null;

export const SidepanelWorkspace = () => {
  const { t } = useTranslation("dashboard");
  const policyActionLabel = (action: string): string => {
    const key = POLICY_ACTION_KEYS[action];
    return key ? t(`nextjob.extension.popup.policy.actions.${key}`) : action;
  };
  const [autofilling, setAutofilling] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isPausePending, setIsPausePending] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [tailoredPitchCopied, setTailoredPitchCopied] = useState(false);
  const [bundle, setBundle] = useState<AutofillBundle | null>(null);
  const [matchApplication, setMatchApplication] =
    useState<ApplicationItem | null>(null);
  const [syncState, setSyncState] = useState<"loading" | "live" | "offline">(
    "loading",
  );

  const handleRefreshBundle = async () => {
    setSyncState("loading");
    const payload = await loadAutofillBundle();
    if (!payload) {
      setSyncState("offline");
      return;
    }
    setBundle(payload);
    setIsPaused(payload.automationPaused);
    setSyncState("live");
    const applications = await loadApplications();
    setMatchApplication(selectMatchApplication(applications));
  };

  useEffect(() => {
    let cancelled = false;
    void loadAutofillBundle().then((payload) => {
      if (cancelled) return null;
      if (!payload) {
        setSyncState("offline");
        return null;
      }
      setBundle(payload);
      setIsPaused(payload.automationPaused);
      setSyncState("live");
      return null;
    });
    void loadApplications().then((applications) => {
      if (cancelled) return null;
      setMatchApplication(selectMatchApplication(applications));
      return null;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTogglePause = async (checked: boolean) => {
    const previous = isPaused;
    setIsPausePending(true);
    setPauseError(null);
    try {
      const response = await extensionFetch("/api/nextjob/extension/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: checked }),
      });
      if (!response.ok) {
        setIsPaused(previous);
        setPauseError(
          t(
            checked
              ? "nextjob.extension.popup.pauseFailed"
              : "nextjob.extension.popup.resumeFailed",
          ),
        );
        return;
      }
      // Only reflect the new state once the server has confirmed it.
      setIsPaused(checked);
    } catch {
      setIsPaused(previous);
      setPauseError(t("nextjob.extension.popup.networkError"));
    } finally {
      setIsPausePending(false);
    }
  };

  const handleAutofill = async () => {
    if (isPaused) return;
    setAutofilling(true);
    try {
      let hasFilled = false;
      if (typeof browser !== "undefined" && browser.tabs) {
        const [tab] = await browser.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tab?.id) {
          // The page's content script answers { ok } with whether it filled
          // anything; no answer means no form here.
          const response: unknown = await browser.tabs.sendMessage(tab.id, {
            type: "NEXTJOB_TRIGGER_AUTOFILL",
            payload: { requireReview: true },
          });
          hasFilled =
            typeof response === "object" &&
            response !== null &&
            "ok" in response &&
            response.ok === true;
        }
      }
      setAutofilled(hasFilled);
    } catch {
      setAutofilled(false);
    } finally {
      setAutofilling(false);
    }
  };

  const pitchText = bundle?.profile.summary || "";

  const handleCopyPitch = () => {
    void navigator.clipboard.writeText(pitchText);
    setTailoredPitchCopied(true);
    setTimeout(() => setTailoredPitchCopied(false), 2000);
  };

  return (
    <div className="text-foreground flex h-full w-full flex-col gap-3.5 font-sans text-sm">
      {/* Header Bar */}
      <div className="border-border/50 flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
            NJ
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm leading-none font-semibold tracking-tight">
              {t(`${PREFIX}.title`)}
            </h1>
            <p
              dir="auto"
              className="text-muted-foreground mt-0.5 truncate text-[11px]"
            >
              {bundle?.profile.fullName || t(`${PREFIX}.subtitle`)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Green only when the profile is actually live. */}
          <Badge
            variant={syncState === "live" ? "success" : "outline"}
            className="gap-1 px-1.5 py-0.5 text-[10px]"
          >
            {t(`${PREFIX}.sync.${syncState}`)}
          </Badge>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            onClick={() => {
              void handleRefreshBundle();
            }}
            aria-label={t(`${PREFIX}.refresh`)}
          >
            <Icons.Undo2 />
          </Button>
        </div>
      </div>

      {/* Match Header Card */}
      {matchApplication ? (
        <Card className="bg-surface-pastel-mint border-surface-pastel-mint-border rounded-xl border shadow-none">
          <CardHeader className="p-3.5 pb-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="truncate text-sm font-semibold">
                  {matchApplication.roleTitle}
                </CardTitle>
                <CardDescription className="text-muted-foreground mt-0.5 truncate text-xs">
                  {matchApplication.company}
                </CardDescription>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <Badge variant="secondary" className="text-[10px] font-medium">
                  {t(
                    `nextjob.applications.workspace.statuses.${statusKey(matchApplication.uiStatus)}`,
                    { defaultValue: matchApplication.uiStatus },
                  )}
                </Badge>
              </div>
            </div>
          </CardHeader>
          {matchApplication.uncertaintyReason ? (
            <CardContent className="px-3.5 pt-0 pb-3.5">
              <p className="text-muted-foreground text-xs leading-relaxed">
                {matchApplication.uncertaintyReason}
              </p>
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {/* Pause Switch + Human Gate */}
      <div className="border-border/60 bg-card flex items-center justify-between gap-2 rounded-xl border p-2.5">
        <div className="flex min-w-0 flex-col gap-0.5 pe-2">
          <label
            htmlFor="pause-autofill-toggle"
            className="text-foreground block cursor-pointer text-xs font-medium"
          >
            {t(`${PREFIX}.pause`)}
          </label>
          <p className="text-muted-foreground text-[11px]">
            {t(`${PREFIX}.pauseHint`)}
          </p>
        </div>
        <Switch
          id="pause-autofill-toggle"
          checked={isPaused}
          disabled={isPausePending}
          onCheckedChange={(checked) => {
            void handleTogglePause(checked);
          }}
        />
      </div>
      {pauseError ? (
        <p
          role="status"
          aria-live="polite"
          className="text-destructive -mt-1 px-2.5 text-[11px]"
        >
          {pauseError}
        </p>
      ) : null}

      <Button
        onClick={handleAutofill}
        disabled={autofilling || isPaused}
        className="h-9 w-full text-xs font-medium"
        variant={autofilled ? "outline" : "default"}
      >
        {isPaused ? (
          t(`${PREFIX}.autofillPaused`)
        ) : autofilling ? (
          <>
            <Spinner data-icon="inline-start" />
            <span>{t(`${PREFIX}.autofilling`)}</span>
          </>
        ) : autofilled ? (
          <>
            <Icons.CheckCircle2
              data-icon="inline-start"
              className="text-success"
            />
            <span>{t(`${PREFIX}.autofilled`)}</span>
          </>
        ) : (
          <>
            <Icons.Sparkles data-icon="inline-start" />
            <span>{t(`${PREFIX}.autofill`)}</span>
          </>
        )}
      </Button>

      {/* Tabbed Details */}
      <Tabs defaultValue="fields" className="flex-1">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="fields" className="text-xs">
            {t(`${PREFIX}.tabs.fields`)}
          </TabsTrigger>
          <TabsTrigger value="answers" className="text-xs">
            {t(`${PREFIX}.tabs.answers`)}
          </TabsTrigger>
          <TabsTrigger value="receipts" className="text-xs">
            {t(`${PREFIX}.tabs.receipts`)}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fields" className="mt-2.5 flex flex-col gap-2">
          {bundle?.policyPreview && bundle.policyPreview.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {bundle.policyPreview.map((item) => (
                <div
                  key={item.field.key}
                  className="bg-card flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs"
                >
                  <span className="truncate font-medium">
                    {item.field.label ?? item.field.key}
                  </span>
                  <Badge variant="secondary" className="text-[10px]">
                    {policyActionLabel(item.effectiveClassification.action)}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <Alert>
              <Icons.Info />
              <AlertDescription className="text-xs">
                {t(`${PREFIX}.signInHint`)}
              </AlertDescription>
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="answers" className="mt-2.5 flex flex-col gap-2.5">
          {pitchText ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs font-medium">
                  {t(`${PREFIX}.summary`)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handleCopyPitch}
                >
                  {tailoredPitchCopied ? (
                    <>
                      <Icons.Check
                        data-icon="inline-start"
                        className="text-emerald-500"
                      />
                      <span>{t(`${PREFIX}.copied`)}</span>
                    </>
                  ) : (
                    <>
                      <Icons.Copy data-icon="inline-start" />
                      <span>{t(`${PREFIX}.copy`)}</span>
                    </>
                  )}
                </Button>
              </div>
              <div
                dir="auto"
                className="border-border/60 bg-muted/30 rounded-lg border p-2.5 text-xs leading-relaxed"
              >
                {pitchText}
              </div>
            </div>
          ) : null}

          {bundle?.reusableAnswers && bundle.reusableAnswers.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {bundle.reusableAnswers.slice(0, 4).map((ans) => (
                <div
                  key={ans.id}
                  className="bg-card flex flex-col gap-0.5 rounded-lg border p-2.5 text-xs"
                >
                  <div
                    dir="auto"
                    className="text-muted-foreground text-[10px] font-semibold uppercase"
                  >
                    {ans.questionCategory}
                  </div>
                  <div dir="auto" className="font-medium">
                    {ans.questionPattern}
                  </div>
                  <div dir="auto" className="text-muted-foreground">
                    {ans.verifiedAnswer}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="receipts" className="mt-2.5 flex flex-col gap-2.5">
          <Card className="rounded-xl shadow-none">
            <CardContent className="flex flex-col gap-2.5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{t(`${PREFIX}.queueMode`)}</span>
                <Badge variant="outline" className="text-[10px]">
                  {bundle?.automationMode === "auto_apply"
                    ? t(`${PREFIX}.queueAssisted`)
                    : t(`${PREFIX}.queueReviewFirst`)}
                </Badge>
              </div>
              <Separator />
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {t(`${PREFIX}.finalSubmit`)}
                </span>
                <span className="text-success font-medium">
                  {t(`${PREFIX}.finalSubmitValue`)}
                </span>
              </div>
              {matchApplication?.receipt?.receiptHash ? (
                <div className="text-muted-foreground bg-muted/40 truncate rounded p-1.5 font-mono text-[10px]">
                  {matchApplication.receipt.receiptHash}
                </div>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                nativeButton={false}
                render={
                  <a
                    href={`${getApiBaseUrl()}/dashboard/applications`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t(`${PREFIX}.openApplications`)}
                  />
                }
              >
                <span>{t(`${PREFIX}.openApplications`)}</span>
                <Icons.ArrowUpRight data-icon="inline-end" />
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
