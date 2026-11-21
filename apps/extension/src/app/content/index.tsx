import { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";

import englishDashboard from "@workspace/i18n/translations/en/dashboard.json";
import { logger } from "@workspace/shared/logger";

import "~/assets/styles/globals.css";
import { Button } from "@workspace/ui-web/button";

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
  isDescendantWindow,
  isFinalStepSubmit,
  MULTI_STEP_PLATFORMS,
  panelMountDecision,
  panelOwnershipMessage,
  readPanelOwnership,
  readSubmissionOutcome,
  reportablePageUrl,
  runSyntheticAtsFill,
  waitForForm,
  waitForFormGone,
  watchApplicationSteps,
  watchFormSubmission,
} from "~/modules/connectors";

import { extractJobPageText } from "./job-text";
import {
  createPanelText,
  formatStatus,
  loadPanelText,
  statusPart,
} from "./panel-text";

import type { PanelText, StatusPart } from "./panel-text";
import type { ApiFetchResponse } from "~/lib/messaging";
import type {
  AtsPlatform,
  CandidateProfile,
  ConnectorFillPayload,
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

const SUBMISSION_STATUS_KEY: Record<SubmissionReportOutcome, string> = {
  recorded: "submission.recorded",
  already_recorded: "submission.alreadyRecorded",
  ambiguous: "submission.ambiguous",
  no_match: "submission.noMatch",
  failed: "submission.failed",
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

/**
 * This frame's page address for reports and job ids. An Easy Apply form
 * in an about:blank iframe reports the top page's address instead.
 */
const applicationPageUrl = (frameUrl: string = window.location.href) =>
  reportablePageUrl(frameUrl, () => window.top?.location.href);

const applicationJobPath = (): string => {
  try {
    return new URL(applicationPageUrl()).pathname;
  } catch {
    return window.location.pathname;
  }
};

/** The first connector form in this frame, if any. */
const findConnectorForm = (): HTMLFormElement | null => {
  for (const connector of Object.values(ATS_CONNECTORS)) {
    const form = connector.detect(document).formElement;
    if (form) return form;
  }
  return null;
};

/**
 * The platform this frame belongs to: by address and markup, else by the
 * first connector that recognises the page.
 */
const resolveFramePlatform = (): AtsPlatform => {
  const platform = detectPlatform(document);
  if (platform !== "generic") return platform;
  const hit = Object.values(ATS_CONNECTORS)
    .map((connector) => connector.detect(document))
    .find((detection) => detection.isDetected);
  return hit?.platform ?? "generic";
};

/** Tells the top page whether this frame shows its own panel. */
const announceFramePanel = (active: boolean) => {
  try {
    window.top?.postMessage(panelOwnershipMessage(active), "*");
  } catch (error) {
    logger.warn("Could not tell the page about the panel", error);
  }
};

// English is bundled so the panel is usable at once, and stays usable if
// the background is slow, restarting or unreachable.
const FALLBACK_TEXT = createPanelText({
  locale: "en",
  dir: "ltr",
  strings: englishDashboard.nextjob.extension.content,
});
interface ContentScriptUIProps {
  readonly platform: AtsPlatform;
  readonly detectedCount: number;
}

const isSupportedAtsPlatform = (
  platform: AtsPlatform,
): platform is keyof typeof ATS_CONNECTORS => platform in ATS_CONNECTORS;

const ContentScriptUI = ({ platform, detectedCount }: ContentScriptUIProps) => {
  const [statusParts, setStatusParts] = useState<readonly StatusPart[] | null>(
    null,
  );
  const setStatusText = (parts: StatusPart | readonly StatusPart[]) => {
    setStatusParts("key" in parts ? [parts] : parts);
  };
  const [isSavingJob, setIsSavingJob] = useState(false);
  const capturedUrlsRef = useRef<Set<string>>(new Set());
  // After a fill on a multi-step application, each later step is filled as
  // it renders (#366), for this application only.
  const stepWatchRef = useRef<{
    stop: () => void;
    payload: ConnectorFillPayload;
    isActive: () => boolean;
  } | null>(null);
  useEffect(() => () => stepWatchRef.current?.stop(), []);
  // The panel's copy comes from the background, in the extension's language.
  const [text, setText] = useState<PanelText>(FALLBACK_TEXT);
  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      let next: PanelText | null = null;
      try {
        next = await loadPanelText(() => sendMessage(Message.CONTENT_STRINGS));
      } catch (error) {
        logger.warn("Failed to load the panel's copy", error);
      }
      if (!isCurrent || !next) return;
      setText(next);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, []);

  /** Fills the form on this page; resolves true when any field was filled. */
  const handleAutofill = async (): Promise<boolean> => {
    const t = statusPart;
    setStatusText(t("fetchingProfile"));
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
          setStatusText(t("autofillPaused"));
          return false;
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
      setStatusText(t("profileLoadFailed"));
      return false;
    }

    const fileNotice =
      detectRequiredFileInputs(document).length > 0 ? t("attachResume") : null;

    if (isSupportedAtsPlatform(platform)) {
      const connector = ATS_CONNECTORS[platform];
      const isMultiStep = MULTI_STEP_PLATFORMS.has(platform);
      // A watch that ended (submitted, or another page) is not continued.
      if (stepWatchRef.current && !stepWatchRef.current.isActive()) {
        stepWatchRef.current.stop();
        stepWatchRef.current = null;
      }
      const activeWatch = stepWatchRef.current;
      const payload: ConnectorFillPayload = activeWatch
        ? { ...activeWatch.payload, profile }
        : {
            jobId: applicationJobPath(),
            idempotencyKey: `ext-${Date.now()}`,
            profile,
          };
      // One report per application, from its final submit only.
      const application = { reported: false };
      const onSubmitted = (pageUrl: string) => {
        if (application.reported) return;
        application.reported = true;
        stepWatchRef.current?.stop();
        stepWatchRef.current = null;
        void reportSubmission(applicationPageUrl(pageUrl)).then((outcome) =>
          setStatusText(statusPart(SUBMISSION_STATUS_KEY[outcome])),
        );
      };
      const submitOptions = isMultiStep ? { isFinal: isFinalStepSubmit } : {};
      // True when the form was recognised and its fields are filled, whether
      // just now or on an earlier step (unchanged fields count as done).
      let isAutofilled = false;
      try {
        // A click on a later step continues the same application: only
        // empty fields, and not a duplicate of itself.
        const result = await connector.fill(document, payload, {
          isContinuation: Boolean(activeWatch),
        });
        // Fields left unchanged on a later step were filled earlier: still done.
        isAutofilled =
          result.success &&
          result.filledFieldCount + result.skippedFieldCount > 0;
        const messages: StatusPart[] = [];
        if (result.success) {
          messages.push(
            t("filled", {
              count: result.filledFieldCount,
              skipped: result.skippedFieldCount,
            }),
          );
          if (result.unfilledRequired.length > 0) {
            messages.push(
              t("requiredFields", { count: result.unfilledRequired.length }),
            );
          }
        } else {
          // Connector errors are English internals: say why in the panel's
          // language, log the detail.
          if (result.error) logger.info("Autofill did not fill", result.error);
          messages.push(
            t(
              !result.detected
                ? "noFormDetected"
                : result.isDuplicate
                  ? "duplicateBlocked"
                  : "noFieldsFilled",
            ),
          );
        }
        if (fileNotice) {
          messages.push(fileNotice);
        }
        setStatusText(messages);

        // After a fill, report the candidate's own submit of this form.
        const form = connector.detect(document).formElement;
        if (result.success && form) {
          watchFormSubmission(form, onSubmitted, submitOptions);
        }

        if (result.success && isMultiStep && !stepWatchRef.current) {
          const isActive = () =>
            !application.reported && applicationJobPath() === payload.jobId;
          const stop = watchApplicationSteps(
            document,
            () => {
              const stepForm = connector.detect(document).formElement;
              return stepForm ? [stepForm] : [];
            },
            (stepForm) => {
              const current = stepWatchRef.current;
              if (!current) return;
              const fillStep = async () => {
                try {
                  const step = await connector.fill(stepForm, current.payload, {
                    isContinuation: true,
                  });
                  if (step.filledFieldCount > 0) {
                    setStatusText(
                      t("filled", {
                        count: step.filledFieldCount,
                        skipped: step.skippedFieldCount,
                      }),
                    );
                  }
                  watchFormSubmission(stepForm, onSubmitted, submitOptions);
                } catch (error) {
                  logger.warn("Could not fill the next step", error);
                }
              };
              void fillStep();
            },
            { isActive },
          );
          stepWatchRef.current = { stop, payload, isActive };
        }

        // Record submission intent after a clean fill (results are shown above)
        // so duplicate detection can block accidental resubmission on retry.
        // A later step is the same application, already recorded.
        if (
          !activeWatch &&
          result.success &&
          result.fields.every((field) => field.success)
        ) {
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
          fileNotice ? [t("autofillFailed"), fileNotice] : t("autofillFailed"),
        );
      }
      return isAutofilled;
    }

    const report = runSyntheticAtsFill(document, profile);
    const genericMessages: StatusPart[] = [
      t("filledOf", {
        filled: report.filledCount,
        count: report.detectedCount,
        platform: report.platform,
      }),
    ];
    if (report.unfilledRequired.length > 0) {
      genericMessages.push(
        t("requiredFields", { count: report.unfilledRequired.length }),
      );
    }
    if (fileNotice) {
      genericMessages.push(fileNotice);
    }
    setStatusText(genericMessages);
    return report.filledCount > 0;
  };

  const handleSaveJob = async () => {
    const t = statusPart;
    const pageUrl = window.location.href;
    if (capturedUrlsRef.current.has(pageUrl)) {
      setStatusText(t("jobAlreadySaved"));
      return;
    }
    const text = extractJobPageText();
    if (!text) {
      setStatusText(t("notJobPosting"));
      return;
    }
    setIsSavingJob(true);
    setStatusText(t("savingJob"));
    try {
      const response = await sendMessage(Message.API_FETCH, {
        path: "/api/nextjob/jobs/capture",
        method: "POST",
        body: {
          url: pageUrl,
          title: document.title,
          text,
        },
      });
      if (response.ok) {
        capturedUrlsRef.current.add(pageUrl);
        const data = response.data as { isDuplicate?: boolean } | null;
        setStatusText(data?.isDuplicate ? t("jobDuplicate") : t("jobSaved"));
        return;
      }
      if (response.status === 401) {
        setStatusText(t("signInFirst"));
        window.open(appConfig.url || getApiBaseUrl(), "_blank");
        return;
      }
      setStatusText(
        response.status === 400
          ? t("notJobPosting")
          : t("saveFailed", { status: response.status }),
      );
    } catch (e) {
      console.error("Failed to save job to NextJob", e);
      setStatusText(t("saveNetworkError"));
    } finally {
      setIsSavingJob(false);
    }
  };

  // Keep the message listener registration mount-only; the latest handler is
  // reached through a ref so re-renders never re-register the listener.
  const handleAutofillRef = useRef<() => Promise<boolean>>(handleAutofill);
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
        return handleAutofillRef
          .current()
          .then((isAutofilled) => ({ ok: isAutofilled }));
      }
      return undefined;
    };
    browser.runtime.onMessage.addListener(listener);
    return () => {
      browser.runtime.onMessage.removeListener(listener);
    };
  }, []);

  return (
    <div
      dir={text.dir}
      className="fixed end-4 bottom-4 z-50 flex flex-col items-end gap-1.5"
    >
      {statusParts && (
        <div
          role="status"
          aria-live="polite"
          className="bg-background text-foreground rounded-md border px-2.5 py-1 text-xs shadow-md"
        >
          {formatStatus(statusParts, text)}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={isSavingJob}
          onClick={() => void handleSaveJob()}
        >
          {text.t("saveJob")}
        </Button>
        <Button size="sm" onClick={() => void handleAutofill()}>
          {text.t("autofill", {
            platform: platform.toUpperCase(),
            count: detectedCount,
          })}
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
  // LinkedIn's Easy Apply iframe can be about:blank: run there too when
  // the page that made it matches.
  matchAboutBlank: true,
  cssInjectionMode: "ui",

  async main(ctx) {
    const decision = panelMountDecision({
      isTopFrame: window.top === window,
      platform: resolveFramePlatform(),
      hasForm: Boolean(findConnectorForm()),
    });
    if (decision === "skip") {
      logger.info(
        "NextJob content script skipped frame without detected application form.",
      );
      return;
    }
    const isTopFrame = window.top === window;
    if (decision === "wait") {
      // An embedded application (LinkedIn Easy Apply) can render after load.
      const form = await waitForForm(document, findConnectorForm);
      if (!form || ctx.isInvalid) return;
    }
    const platform = resolveFramePlatform();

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

    if (isTopFrame) {
      // Hide this panel while a frame inside the page shows its own.
      const childPanels = new Set<MessageEventSource>();
      const update = (change: () => void) => {
        const hadChild = childPanels.size > 0;
        change();
        const hasChild = childPanels.size > 0;
        if (hasChild && !hadChild) ui.remove();
        if (!hasChild && hadChild) ui.mount();
      };
      ctx.addEventListener(window, "message", (event) => {
        const active = readPanelOwnership(event.data);
        const source = event.source;
        if (active === null || !source) return;
        if (active) {
          // Only a frame inside this page may take the panel over.
          if (isDescendantWindow(source, window)) {
            update(() => childPanels.add(source));
          }
        } else {
          update(() => childPanels.delete(source));
        }
      });
      // A frame removed with its modal may not get to say it is gone.
      ctx.setInterval(() => {
        if (childPanels.size === 0) return;
        update(() => {
          for (const source of childPanels) {
            if (!isDescendantWindow(source, window)) childPanels.delete(source);
          }
        });
      }, 2000);
      ui.mount();
      return;
    }

    // A frame shows its panel while its application form exists, and
    // tells the top page so only one panel shows.
    let ownsPanel = false;
    ctx.onInvalidated(() => announceFramePanel(false));
    ctx.addEventListener(window, "pagehide", () => announceFramePanel(false));
    // Say it again every 2 s while the panel shows: the top page's script
    // may start after this frame's first message.
    ctx.setInterval(() => {
      if (ownsPanel) announceFramePanel(true);
    }, 2000);
    while (!ctx.isInvalid) {
      ui.mount();
      ownsPanel = true;
      announceFramePanel(true);
      do {
        await waitForFormGone(document, findConnectorForm);
      } while (!ctx.isInvalid && findConnectorForm());
      ui.remove();
      ownsPanel = false;
      announceFramePanel(false);
      if (ctx.isInvalid) return;
      const next = await waitForForm(document, findConnectorForm);
      if (!next) return;
    }
  },
});
