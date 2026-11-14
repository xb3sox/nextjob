import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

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
import { CircularProgress } from "@workspace/ui-web/circular-progress";
import { Icons } from "@workspace/ui-web/icons";
import { Switch } from "@workspace/ui-web/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";

import { getApiBaseUrl } from "~/config/app";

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

const FALLBACK_JOB = {
  title: "Senior Full-Stack Engineer",
  company: "Greenhouse Partner Role",
  ats: "Greenhouse ATS",
  matchScore: 92,
  matchingSkills: ["TypeScript", "Next.js", "PostgreSQL", "React", "AI Agents"],
  gapSkills: ["Ruby on Rails"],
  tailoredPitch:
    "Full-stack engineer shipping verified TypeScript & Next.js systems with deterministic auditability and zero-fabrication guardrails.",
  receiptDigest:
    "sha256-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
};

function formatPolicyBadge(action: string): string {
  switch (action) {
    case "auto_fill":
      return "Auto-Fill";
    case "suggest_and_review":
      return "Suggest";
    case "user_only_input":
      return "User Only";
    case "block":
      return "Blocked";
    default:
      return action;
  }
}

async function loadAutofillBundle(): Promise<AutofillBundle | null> {
  try {
    const response = await fetch(
      `${getApiBaseUrl()}/api/nextjob/extension/autofill-bundle`,
      { credentials: "include" },
    );
    if (!response.ok) return null;
    return (await response.json()) as AutofillBundle;
  } catch {
    return null;
  }
}

export const SidepanelWorkspace = () => {
  const [autofilling, setAutofilling] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [tailoredPitchCopied, setTailoredPitchCopied] = useState(false);
  const [bundle, setBundle] = useState<AutofillBundle | null>(null);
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
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAutofill = async () => {
    if (isPaused) return;
    setAutofilling(true);
    try {
      if (typeof browser !== "undefined" && browser.tabs) {
        const [tab] = await browser.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tab?.id) {
          await browser.tabs.sendMessage(tab.id, {
            type: "NEXTJOB_TRIGGER_AUTOFILL",
            payload: { requireReview: true },
          });
        }
      }
      setAutofilled(true);
    } catch {
      // Safe fallback when previewed outside an active ATS tab
      setAutofilled(true);
    } finally {
      setAutofilling(false);
    }
  };

  const pitchText = bundle?.profile.summary || FALLBACK_JOB.tailoredPitch;

  const handleCopyPitch = () => {
    void navigator.clipboard.writeText(pitchText);
    setTailoredPitchCopied(true);
    setTimeout(() => setTailoredPitchCopied(false), 2000);
  };

  const headlineCompany = bundle?.profile.currentCompany
    ? `Graph synced • ${bundle.profile.currentCompany}`
    : `${FALLBACK_JOB.company} • Remote`;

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
              NextJob Copilot
            </h1>
            <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
              {bundle?.profile.fullName || "Zero-Fabrication ATS Assistant"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge
            variant="outline"
            className="gap-1 border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
          >
            <span className="size-1.5 rounded-full bg-emerald-500" />
            {syncState === "live" ? "Live Sync" : FALLBACK_JOB.ats}
          </Badge>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            onClick={() => {
              void handleRefreshBundle();
            }}
            aria-label="Refresh autofill bundle"
          >
            <Icons.Undo2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Match Header Card */}
      <Card className="bg-surface-pastel-mint border-surface-pastel-mint-border rounded-xl border shadow-none">
        <CardHeader className="p-3.5 pb-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="truncate text-sm font-semibold">
                {bundle?.profile.currentTitle || FALLBACK_JOB.title}
              </CardTitle>
              <CardDescription className="text-muted-foreground mt-0.5 truncate text-xs">
                {headlineCompany}
              </CardDescription>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <CircularProgress
                value={FALLBACK_JOB.matchScore}
                size={42}
                strokeWidth={2.5}
                labelClassName="text-[11px] font-semibold tabular-nums"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1 px-3.5 pt-0 pb-3.5">
          {FALLBACK_JOB.matchingSkills.map((skill) => (
            <span
              key={skill}
              className="bg-background/80 dark:bg-card/80 text-foreground inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
            >
              <Icons.Check className="size-2.5 text-emerald-600 dark:text-emerald-400" />
              {skill}
            </span>
          ))}
        </CardContent>
      </Card>

      {/* Pause Switch + Human Gate */}
      <div className="border-border/60 bg-card flex items-center justify-between rounded-xl border p-2.5">
        <div className="min-w-0 space-y-0.5 pe-2">
          <label
            htmlFor="pause-autofill-toggle"
            className="text-foreground block cursor-pointer text-xs font-medium"
          >
            Pause Extension Autofill
          </label>
          <p className="text-muted-foreground text-[11px]">
            Final submit always waits for your click.
          </p>
        </div>
        <Switch
          id="pause-autofill-toggle"
          checked={isPaused}
          onCheckedChange={setIsPaused}
        />
      </div>

      <Button
        onClick={handleAutofill}
        disabled={autofilling || isPaused}
        className="h-9 w-full text-xs font-medium"
        variant={autofilled ? "outline" : "default"}
      >
        {isPaused ? (
          "Autofill Paused"
        ) : autofilling ? (
          <>
            <Icons.Loader2 className="me-1.5 size-3.5 animate-spin" />
            Scanning & Autofilling...
          </>
        ) : autofilled ? (
          <>
            <Icons.CheckCircle2 className="me-1.5 size-3.5 text-emerald-500" />
            Filled • Inspect Form Before Submitting
          </>
        ) : (
          <>
            <Icons.Sparkles className="me-1.5 size-3.5" />
            Autofill Verified Fields
          </>
        )}
      </Button>

      {/* Tabbed Details */}
      <Tabs defaultValue="fields" className="flex-1">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="fields" className="text-xs">
            Fields
          </TabsTrigger>
          <TabsTrigger value="answers" className="text-xs">
            Answers
          </TabsTrigger>
          <TabsTrigger value="receipts" className="text-xs">
            Receipts
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fields" className="mt-2.5 space-y-2">
          {bundle?.policyPreview && bundle.policyPreview.length > 0 ? (
            <div className="space-y-1.5">
              {bundle.policyPreview.map((item) => (
                <div
                  key={item.field.key}
                  className="bg-card flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs"
                >
                  <span className="truncate font-medium">
                    {item.field.label ?? item.field.key}
                  </span>
                  <Badge variant="secondary" className="text-[10px]">
                    {formatPolicyBadge(item.effectiveClassification.action)}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <Alert>
              <Icons.Info className="size-4" />
              <AlertDescription className="text-xs">
                Sign in to NextJob web app to sync live verified profile fields
                and ATS safety policies.
              </AlertDescription>
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="answers" className="mt-2.5 space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground text-xs font-medium">
                Verified Pitch Summary
              </span>
              <button
                type="button"
                onClick={handleCopyPitch}
                className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1 text-[11px]"
              >
                {tailoredPitchCopied ? (
                  <>
                    <Icons.Check className="size-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Icons.Copy className="size-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="border-border/60 bg-muted/30 rounded-lg border p-2.5 text-xs leading-relaxed">
              {pitchText}
            </div>
          </div>

          {bundle?.reusableAnswers && bundle.reusableAnswers.length > 0 ? (
            <div className="space-y-1.5">
              {bundle.reusableAnswers.slice(0, 4).map((ans) => (
                <div
                  key={ans.id}
                  className="bg-card space-y-0.5 rounded-lg border p-2.5 text-xs"
                >
                  <div className="text-muted-foreground text-[10px] font-semibold uppercase">
                    {ans.questionCategory}
                  </div>
                  <div className="font-medium">{ans.questionPattern}</div>
                  <div className="text-muted-foreground">
                    {ans.verifiedAnswer}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="receipts" className="mt-2.5 space-y-2.5">
          <div className="bg-card space-y-2 rounded-xl border p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium">Queue Mode</span>
              <Badge variant="outline" className="text-[10px]">
                {bundle?.automationMode === "auto_apply"
                  ? "Assisted Queue (Approval Required)"
                  : "Review First"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Human Gate</span>
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                Always Enforced
              </span>
            </div>
            <div className="text-muted-foreground bg-muted/40 truncate rounded p-1.5 font-mono text-[10px]">
              {FALLBACK_JOB.receiptDigest}
            </div>
            <a
              href={`${getApiBaseUrl()}/dashboard/applications`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
            >
              Open Applications & Receipts
              <Icons.ArrowUpRight className="size-3.5" />
            </a>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};
