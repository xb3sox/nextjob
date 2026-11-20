/* eslint-disable i18next/no-literal-string */
import { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";

import { logger } from "@workspace/shared/logger";
import { Button } from "@workspace/ui-web/button";

import "~/assets/styles/globals.css";
import { appConfig, getApiBaseUrl } from "~/config/app";
import { Message, sendMessage } from "~/lib/messaging";
import {
  createAshbyConnector,
  createGreenhouseConnector,
  createIndeedConnector,
  createLeverConnector,
  createLinkedinConnector,
  createWorkdayConnector,
  detectFields,
  detectPlatform,
  detectRequiredFileInputs,
  readSubmissionOutcome,
  runSyntheticAtsFill,
  watchFormSubmission,
} from "~/modules/connectors";

import type { ApiFetchResponse } from "~/lib/messaging";
import type {
  AtsPlatform,
  CandidateProfile,
  SubmissionReportOutcome,
} from "~/modules/connectors";

const ATS_CONNECTORS = {
  greenhouse: createGreenhouseConnector(),
  lever: createLeverConnector(),
  workday: createWorkdayConnector(),
  ashby: createAshbyConnector(),
  linkedin: createLinkedinConnector(),
  indeed: createIndeedConnector(),
} as const;

const MAX_CAPTURE_TEXT_CHARS = 15000;
const MIN_CAPTURE_CANDIDATE_CHARS = 200;

const extractJobPageText = (): string => {
  const selectorGroups = ['[class*="job"]', "[data-qa]", "article", "main"];
  for (const selector of selectorGroups) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const text = (el.innerText || "").trim();
      if (text.length >= MIN_CAPTURE_CANDIDATE_CHARS) {
        return text.slice(0, MAX_CAPTURE_TEXT_CHARS);
      }
    }
  }
  return (document.body?.innerText || "")
    .trim()
    .slice(0, MAX_CAPTURE_TEXT_CHARS);
};

const SUBMISSION_STATUS: Record<SubmissionReportOutcome, string> = {
  recorded:
    "Submission recorded in NextJob as unverified. Add the employer's confirmation when it arrives.",
  already_recorded: "This submission is already recorded in NextJob.",
  ambiguous:
    "Not recorded: more than one approved NextJob application matches this page. Record it in the web app.",
  no_match: "Not recorded: no approved NextJob application matches this page.",
  failed:
    "Could not record this submission in NextJob. Record it in the web app.",
};

/**
 * Tells the server the candidate submitted the form on this page. The
 * server records it against the one approved application for this job,
 * as submitted but unverified.
 */
const reportSubmission = async (
  pageUrl: string,
): Promise<SubmissionReportOutcome> => {
  try {
    const response = await sendMessage(Message.API_FETCH, {
      path: "/api/nextjob/extension/submissions",
      method: "POST",
      body: { pageUrl },
    });
    return readSubmissionOutcome(response.ok, response.data);
  } catch (error) {
    logger.warn("Failed to report the application submission", error);
    return "failed";
  }
};

const formatRequiredFieldsNotice = (count: number): string =>
  `${count} required field${count === 1 ? "" : "s"} need manual input`;

interface ContentScriptUIProps {
  readonly platform: AtsPlatform;
  readonly detectedCount: number;
}

const isSupportedAtsPlatform = (
  platform: AtsPlatform,
): platform is keyof typeof ATS_CONNECTORS => platform in ATS_CONNECTORS;

const ContentScriptUI = ({ platform, detectedCount }: ContentScriptUIProps) => {
  const [statusText, setStatusText] = useState<string | null>(null);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const capturedUrlsRef = useRef<Set<string>>(new Set());

  const handleAutofill = async () => {
    setStatusText("Fetching profile...");
    let profile: CandidateProfile | null = null;
    try {
      // All API calls are relayed through the background service worker —
      // direct content-script fetches break on CORS/SameSite cookies.
      const response: ApiFetchResponse = await sendMessage(Message.API_FETCH, {
        path: "/api/nextjob/extension/autofill-bundle",
      });
      if (response.ok) {
        const data = response.data as {
          automationPaused?: boolean;
          profile?: {
            firstName?: string;
            lastName?: string;
            fullName?: string;
            email?: string;
            phone?: string;
            linkedinUrl?: string;
            githubUrl?: string;
            portfolioUrl?: string;
            workAuthorization?: "yes" | "no";
            sponsorship?: "yes" | "no";
            customAnswers?: Record<string, string>;
          };
        } | null;
        if (data?.automationPaused) {
          setStatusText("Autofill is paused.");
          return;
        }
        if (data?.profile) {
          // Map backend profile structure to CandidateProfile if necessary
          profile = {
            firstName: data.profile.firstName || "",
            lastName: data.profile.lastName || "",
            fullName: data.profile.fullName || "",
            email: data.profile.email || "",
            phone: data.profile.phone || "",
            linkedin: data.profile.linkedinUrl || "",
            github: data.profile.githubUrl || "",
            portfolio: data.profile.portfolioUrl || "",
            workAuthorization: data.profile.workAuthorization,
            sponsorship: data.profile.sponsorship,
            customAnswers:
              data.profile.customAnswers &&
              typeof data.profile.customAnswers === "object"
                ? data.profile.customAnswers
                : undefined,
          };
        }
      }
    } catch (e) {
      console.error("Failed to fetch profile bundle", e);
    }

    if (!profile) {
      setStatusText("Failed to load profile. Please log in.");
      return;
    }

    const fileNotice =
      detectRequiredFileInputs(document).length > 0
        ? "Attach resume manually."
        : null;

    if (isSupportedAtsPlatform(platform)) {
      const connector = ATS_CONNECTORS[platform];
      const payload = {
        jobId: window.location.pathname,
        idempotencyKey: `ext-${Date.now()}`,
        profile,
      };
      try {
        const result = await connector.fill(document, payload);
        const messages: string[] = [];
        if (result.success) {
          messages.push(
            `NextJob Autofilled ${result.filledFieldCount} fields (${result.skippedFieldCount} unchanged)`,
          );
          if (result.unfilledRequired.length > 0) {
            messages.push(
              formatRequiredFieldsNotice(result.unfilledRequired.length),
            );
          }
        } else {
          messages.push(result.error ?? "No matching fields filled");
        }
        if (fileNotice) {
          messages.push(fileNotice);
        }
        setStatusText(messages.join(" — "));

        // After a fill, report the candidate's own submit of this form.
        const form = connector.detect(document).formElement;
        if (result.success && form) {
          watchFormSubmission(form, (pageUrl) => {
            void reportSubmission(pageUrl).then((outcome) =>
              setStatusText(SUBMISSION_STATUS[outcome]),
            );
          });
        }

        // Record submission intent after a clean fill (results are shown above)
        // so duplicate detection can block accidental resubmission on retry.
        if (result.success && result.fields.every((field) => field.success)) {
          try {
            await connector.recordSubmission(
              payload.jobId,
              payload.idempotencyKey,
              result.submissionHash,
            );
          } catch (e) {
            logger.warn("Failed to record submission intent", e);
          }
        }
      } catch (e) {
        logger.error("Autofill failed", e);
        setStatusText(
          fileNotice
            ? `Autofill failed — ${fileNotice}`
            : "Autofill failed on this page.",
        );
      }
      return;
    }

    const report = runSyntheticAtsFill(document, profile);
    const genericMessages: string[] = [
      `NextJob Autofilled ${report.filledCount}/${report.detectedCount} fields (${report.platform})`,
    ];
    if (report.unfilledRequired.length > 0) {
      genericMessages.push(
        formatRequiredFieldsNotice(report.unfilledRequired.length),
      );
    }
    if (fileNotice) {
      genericMessages.push(fileNotice);
    }
    setStatusText(genericMessages.join(" — "));
  };

  const handleSaveJob = async () => {
    const pageUrl = window.location.href;
    if (capturedUrlsRef.current.has(pageUrl)) {
      setStatusText("Job already saved to NextJob this session.");
      return;
    }
    setIsSavingJob(true);
    setStatusText("Saving job to NextJob...");
    try {
      const response = await sendMessage(Message.API_FETCH, {
        path: "/api/nextjob/jobs/capture",
        method: "POST",
        body: {
          url: pageUrl,
          title: document.title,
          text: extractJobPageText(),
        },
      });
      if (response.ok) {
        capturedUrlsRef.current.add(pageUrl);
        const data = response.data as { isDuplicate?: boolean } | null;
        setStatusText(
          data?.isDuplicate
            ? "Job already exists in NextJob (duplicate)."
            : "Saved to NextJob.",
        );
        return;
      }
      if (response.status === 401) {
        setStatusText("Sign in to NextJob web app first.");
        window.open(appConfig.url || getApiBaseUrl(), "_blank");
        return;
      }
      setStatusText(
        response.status === 400
          ? "Page doesn't look like a job posting."
          : `Failed to save job (status ${response.status}).`,
      );
    } catch (e) {
      console.error("Failed to save job to NextJob", e);
      setStatusText("Network error while saving job.");
    } finally {
      setIsSavingJob(false);
    }
  };

  // Keep the message listener registration mount-only; the latest handler is
  // reached through a ref so re-renders never re-register the listener.
  const handleAutofillRef = useRef<() => Promise<void>>(handleAutofill);
  useEffect(() => {
    handleAutofillRef.current = handleAutofill;
  });

  useEffect(() => {
    if (typeof browser === "undefined" || !browser.runtime?.onMessage) {
      return;
    }
    const listener = (message: unknown) => {
      if (
        typeof message === "object" &&
        message !== null &&
        (message as { type?: string }).type === "NEXTJOB_TRIGGER_AUTOFILL"
      ) {
        return handleAutofillRef.current().then(() => ({ ok: true }));
      }
      return undefined;
    };
    browser.runtime.onMessage.addListener(listener);
    return () => {
      browser.runtime.onMessage.removeListener(listener);
    };
  }, []);

  return (
    <div className="fixed end-4 bottom-4 z-50 flex flex-col items-end gap-1.5">
      {statusText && (
        <div
          role="status"
          aria-live="polite"
          className="bg-background text-foreground rounded-md border px-2.5 py-1 text-xs shadow-md"
        >
          {statusText}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={isSavingJob}
          onClick={() => void handleSaveJob()}
        >
          Save to NextJob
        </Button>
        <Button size="sm" onClick={() => void handleAutofill()}>
          {`NextJob Autofill (${platform.toUpperCase()} • ${detectedCount} fields)`}
        </Button>
      </div>
    </div>
  );
};

export default defineContentScript({
  matches: [
    "*://*.greenhouse.io/*",
    "*://*.lever.co/*",
    "*://*.myworkdayjobs.com/*",
    "*://*.ashbyhq.com/*",
    "*://*.linkedin.com/jobs/*",
    "*://*.indeed.com/*",
  ],
  // Embedded ATS forms often render inside nested iframes (e.g. Greenhouse
  // embeds on company career sites) — run in every frame and gate rendering
  // on per-frame form/platform detection below.
  allFrames: true,
  cssInjectionMode: "ui",

  async main(ctx) {
    const platform = detectPlatform(document);
    const hasDetectedForm = Object.values(ATS_CONNECTORS).some(
      (connector) => connector.detect(document).isDetected,
    );

    if (platform === "generic" && !hasDetectedForm) {
      logger.info(
        "NextJob content script skipped frame without detected application form.",
      );
      return;
    }

    const detectedCount = detectFields(document).length;
    logger.info("NextJob ATS Connector content script initialized.");

    const ui = await createShadowRootUi(ctx, {
      name: "nextjob-extension",
      position: "overlay",
      anchor: "body",
      zIndex: 2147483647,
      onMount: (container) => {
        const app = document.createElement("div");
        container.append(app);

        const root = ReactDOM.createRoot(app);
        root.render(
          <ContentScriptUI platform={platform} detectedCount={detectedCount} />,
        );
        return root;
      },
      onRemove: (root) => {
        root?.unmount();
      },
    });

    ui.mount();
  },
});
