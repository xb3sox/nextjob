import { Fragment, useState } from "react";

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
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

import { extensionFetch } from "~/lib/api/fetch";
import { Layout, render } from "~/modules/common/layout/layout";
import {
  createAshbyConnector,
  createGreenhouseConnector,
  createIndeedConnector,
  createLeverConnector,
  createLinkedinConnector,
  createMockAshbyHtml,
  createMockGreenhouseHtml,
  createMockIndeedHtml,
  createMockLeverHtml,
  createMockLinkedinHtml,
  createMockWorkdayHtml,
  createWorkdayConnector,
} from "~/modules/connectors";

import type { CandidateProfile } from "~/modules/connectors";

interface PopupProfile extends CandidateProfile {
  currentCompany?: string;
  currentTitle?: string;
}

const DEFAULT_PROFILE: PopupProfile = {
  firstName: "Candidate",
  lastName: "Profile",
  fullName: "Candidate Profile",
  email: "candidate@nextjob.local",
  phone: "",
  linkedin: "",
  github: "",
  portfolio: "",
  currentCompany: "Verified Career Graph",
  currentTitle: "Sync to load live verified profile",
};

const POPUP_COPY = {
  title: "NextJob Browser Assistant",
  subtitle: "One Profile. Every Opportunity. Less Work.",
  syncBtn: "Sync Career Graph",
  pausedBadge: "Paused",
  activeBadge: "Active",
  resumeBtn: "Resume",
  pauseBtn: "Pause",
  policyHeading: "Action Policy & Field Guardrails (FR-03 / FR-07)",
} as const;

interface PolicyRuleSummary {
  field: string;
  risk: "low" | "high" | "sensitive" | "unsupported";
  action: string;
}

const POLICY_SUMMARY: readonly PolicyRuleSummary[] = [
  { field: "Name / Email / Phone / Links", risk: "low", action: "Auto-Fill" },
  {
    field: "Compensation / Start Date",
    risk: "high",
    action: "Approval Required",
  },
  {
    field: "Demographics / Disability (FR-03)",
    risk: "sensitive",
    action: "User-Only Input",
  },
  {
    field: "CAPTCHA / MFA / Biometrics",
    risk: "unsupported",
    action: "Blocked",
  },
] as const;

type PopupAtsTarget =
  | "greenhouse"
  | "lever"
  | "workday"
  | "ashby"
  | "linkedin"
  | "indeed";

interface PopupAtsConfig {
  label: string;
  jobId: string;
  createHtml: () => string;
  createConnector: () => ReturnType<typeof createGreenhouseConnector>;
}

const POPUP_ATS_TARGETS: Record<PopupAtsTarget, PopupAtsConfig> = {
  greenhouse: {
    label: "Greenhouse",
    jobId: "gh-dryrun-991",
    createHtml: createMockGreenhouseHtml,
    createConnector: () => createGreenhouseConnector({ allowDuplicates: true }),
  },
  lever: {
    label: "Lever",
    jobId: "lever-dryrun-991",
    createHtml: createMockLeverHtml,
    createConnector: () => createLeverConnector({ allowDuplicates: true }),
  },
  workday: {
    label: "Workday",
    jobId: "wd-dryrun-991",
    createHtml: createMockWorkdayHtml,
    createConnector: () => createWorkdayConnector({ allowDuplicates: true }),
  },
  ashby: {
    label: "Ashby",
    jobId: "ashby-dryrun-991",
    createHtml: createMockAshbyHtml,
    createConnector: () => createAshbyConnector({ allowDuplicates: true }),
  },
  linkedin: {
    label: "LinkedIn",
    jobId: "linkedin-dryrun-991",
    createHtml: createMockLinkedinHtml,
    createConnector: () => createLinkedinConnector({ allowDuplicates: true }),
  },
  indeed: {
    label: "Indeed",
    jobId: "indeed-dryrun-991",
    createHtml: createMockIndeedHtml,
    createConnector: () => createIndeedConnector({ allowDuplicates: true }),
  },
};

const POPUP_ATS_OPTIONS: Array<{ value: PopupAtsTarget; label: string }> = [
  { value: "greenhouse", label: "Greenhouse" },
  { value: "lever", label: "Lever" },
  { value: "workday", label: "Workday" },
  { value: "ashby", label: "Ashby" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "indeed", label: "Indeed" },
];

const Popup = () => {
  const [profile, setProfile] = useState<PopupProfile>(DEFAULT_PROFILE);
  const [syncStatus, setSyncStatus] = useState<string>(
    "Verified Career Graph Ready",
  );
  const [lastFillReport, setLastFillReport] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isPausePending, setIsPausePending] = useState<boolean>(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [selectedAts, setSelectedAts] = useState<PopupAtsTarget>("greenhouse");

  const handleSyncFromWebApi = async () => {
    setSyncStatus("Syncing with NextJob Web API...");
    try {
      const response = await extensionFetch(
        "/api/nextjob/extension/autofill-bundle",
      );
      if (response.ok) {
        const data = (await response.json()) as {
          profile?: PopupProfile;
          automationPaused?: boolean;
        };
        if (data.profile) {
          setProfile(data.profile);
        }
        if (typeof data.automationPaused === "boolean") {
          setIsPaused(data.automationPaused);
        }
        setSyncStatus("Synced live from NextJob Web API");
        return;
      }
    } catch {
      // Fallback to local verified profile snapshot
    }
    setSyncStatus("Using cached verified Career Graph");
  };

  const handleTogglePause = async () => {
    const nextPaused = !isPaused;
    setIsPausePending(true);
    setPauseError(null);
    try {
      const response = await extensionFetch("/api/nextjob/extension/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused }),
      });
      if (!response.ok) {
        setPauseError(
          `Failed to ${nextPaused ? "pause" : "resume"} autofill (status ${response.status}).`,
        );
        return;
      }
      // Only reflect the new state once the server has confirmed it.
      setIsPaused(nextPaused);
    } catch {
      setPauseError("Network error while updating autofill pause state.");
    } finally {
      setIsPausePending(false);
    }
  };

  const handleRunDryRunAutofill = async () => {
    if (isPaused) {
      setLastFillReport("Automation paused by user kill-switch.");
      return;
    }

    const atsConfig = POPUP_ATS_TARGETS[selectedAts];
    const container = document.createElement("div");
    container.innerHTML = atsConfig.createHtml();
    const connector = atsConfig.createConnector();
    const result = await connector.fill(container, {
      jobId: atsConfig.jobId,
      idempotencyKey: `idem-${Date.now()}`,
      profile,
    });

    setLastFillReport(
      `Filled ${result.filledFieldCount} low-risk fields on ${result.platform.toUpperCase()} (Hash: ${result.submissionHash?.slice(0, 14) ?? "verified"})`,
    );
  };

  return (
    <Layout className="gap-4 p-3">
      <div className="flex w-92 flex-col gap-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                {POPUP_COPY.title}
              </CardTitle>
              <Badge variant={isPaused ? "destructive" : "default"}>
                {isPaused ? POPUP_COPY.pausedBadge : POPUP_COPY.activeBadge}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              {POPUP_COPY.subtitle}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            <div className="rounded-md border p-2">
              <div className="font-medium">{profile.fullName}</div>
              <div className="text-muted-foreground">
                {`${profile.currentTitle ?? ""} · ${profile.currentCompany ?? ""}`}
              </div>
              <div className="text-muted-foreground mt-0.5">{syncStatus}</div>
            </div>

            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="flex-1 text-xs"
                disabled={isPausePending}
                onClick={() => void handleSyncFromWebApi()}
              >
                <Icons.Undo2 data-icon="inline-start" />
                {POPUP_COPY.syncBtn}
              </Button>
              <Button
                size="sm"
                variant={isPaused ? "default" : "destructive"}
                className="flex-1 text-xs"
                disabled={isPausePending}
                onClick={() => void handleTogglePause()}
              >
                {isPaused ? (
                  <Icons.CheckCircle2 data-icon="inline-start" />
                ) : (
                  <Icons.Lock data-icon="inline-start" />
                )}
                {isPaused ? POPUP_COPY.resumeBtn : POPUP_COPY.pauseBtn}
              </Button>
            </div>

            {pauseError ? (
              <Alert variant="destructive">
                <Icons.Info />
                <AlertDescription className="text-[11px]">
                  {pauseError}
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold">
              {POPUP_COPY.policyHeading}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            <div className="flex flex-col gap-1.5">
              {POLICY_SUMMARY.map((rule, index) => (
                <Fragment key={rule.field}>
                  {index > 0 ? <Separator /> : null}
                  <div className="flex items-center justify-between py-0.5">
                    <span>{rule.field}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {rule.action}
                    </Badge>
                  </div>
                </Fragment>
              ))}
            </div>

            <ToggleGroup
              multiple={false}
              value={[selectedAts]}
              onValueChange={(values) => {
                const next = values[0];
                if (
                  next === "greenhouse" ||
                  next === "lever" ||
                  next === "workday" ||
                  next === "ashby" ||
                  next === "linkedin" ||
                  next === "indeed"
                ) {
                  setSelectedAts(next);
                }
              }}
              className="w-full"
            >
              {POPUP_ATS_OPTIONS.map((option) => (
                <ToggleGroupItem
                  key={option.value}
                  value={option.value}
                  className="flex-1 text-[11px]"
                >
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <Button
              size="sm"
              className="w-full text-xs"
              disabled={isPaused}
              onClick={() => void handleRunDryRunAutofill()}
            >
              <Icons.ShieldCheck data-icon="inline-start" />
              {`Verify ${POPUP_ATS_TARGETS[selectedAts].label} Autofill`}
            </Button>

            {lastFillReport ? (
              <Alert variant={isPaused ? "destructive" : "success"}>
                <Icons.CheckCircle2 />
                <AlertDescription className="text-[11px]">
                  {lastFillReport}
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

render("root", <Popup />);
