import { findCustomAnswer } from "./custom-answers";
import { detectFields, fillField, isFillExcludedField } from "./detector";
import {
  clearSubmissionRecords,
  getSubmissionRecords,
  saveSubmissionRecords,
} from "./submission-store";

import type {
  AtsPlatform,
  CandidateProfile,
  ConnectorDetectionResult,
  ConnectorFillPayload,
  ConnectorFillResult,
  DetectedField,
  FilledFieldReport,
  SubmissionRecord,
} from "./types";

export interface AtsConnectorOptions {
  storageKey?: string;
  allowDuplicates?: boolean;
}

/**
 * A continuation fill is a later step of an application the candidate
 * already asked NextJob to fill (Workday's next page, the next screen of
 * LinkedIn Easy Apply). It runs without a click, so it fills only empty
 * fields, never changing what the candidate typed, and it is not a new
 * application, so the duplicate check does not apply.
 */
export interface ConnectorFillOptions {
  isContinuation?: boolean;
}

export interface AtsConnectorConfig {
  platform: AtsPlatform;
  defaultStorageKey: string;
  formSelector: string;
  hostnamePattern: RegExp;
  jobIdRegex?: RegExp;
  notFoundMessage: string;
}

export interface AtsConnectorInstance {
  detect: (root?: ParentNode) => ConnectorDetectionResult;
  isDuplicate: (jobId: string, idempotencyKey?: string) => Promise<boolean>;
  fill: (
    root: ParentNode,
    payload: ConnectorFillPayload,
    options?: ConnectorFillOptions,
  ) => Promise<ConnectorFillResult>;
  recordSubmission: (
    jobId: string,
    idempotencyKey: string,
    submissionHash?: string,
  ) => Promise<SubmissionRecord>;
  clearHistory: () => Promise<void>;
}

const computeSubmissionHash = async (
  jobId: string,
  email: string,
  idempotencyKey: string,
): Promise<string> => {
  const raw = `${jobId}:${email}:${idempotencyKey}`;
  const msgBuffer = new TextEncoder().encode(raw);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

const resolveProfileFieldValue = (
  field: Pick<DetectedField, "key" | "name" | "id" | "label">,
  profile: CandidateProfile,
  answers?: Record<string, string>,
): string => {
  const { key } = field;
  const combinedCustom = { ...profile.customAnswers, ...answers };
  switch (key) {
    case "firstName":
      return profile.firstName;
    case "lastName":
      return profile.lastName;
    case "fullName":
      return profile.fullName;
    case "email":
      return profile.email;
    case "phone":
      return profile.phone;
    case "linkedin":
      return profile.linkedin ?? "";
    case "github":
      return profile.github ?? "";
    case "portfolio":
      return profile.portfolio ?? "";
    case "workAuthorization":
      return profile.workAuthorization
        ? profile.workAuthorization === "yes"
          ? "1"
          : "0"
        : "";
    case "sponsorship":
      return profile.sponsorship
        ? profile.sponsorship === "yes"
          ? "1"
          : "0"
        : "";
    default:
      // Exact category match on the field's name, id or visible label.
      return findCustomAnswer(
        [field.name, field.id, field.label],
        combinedCustom,
      );
  }
};

/** Whether a control already holds an answer: checked for a choice, else a value. */
const hasCandidateInput = (element: DetectedField["element"]): boolean =>
  element instanceof HTMLInputElement &&
  (element.type === "checkbox" || element.type === "radio")
    ? element.checked
    : element.value !== "";

const isFormElement = (node: ParentNode): node is HTMLFormElement =>
  (node as Node).nodeType === 1 &&
  (node as Element).tagName.toLowerCase() === "form";

export const detectConfiguredForm = (
  config: AtsConnectorConfig,
  root: ParentNode = document,
): ConnectorDetectionResult => {
  // A step form can be passed as the root itself.
  const form =
    isFormElement(root) && root.matches(config.formSelector)
      ? root
      : root.querySelector<HTMLFormElement>(config.formSelector);
  const hasHostname =
    typeof window !== "undefined" &&
    Boolean(window.location) &&
    config.hostnamePattern.test(window.location.hostname);

  const isDetected = Boolean(form || hasHostname);
  const confidence =
    form && hasHostname ? 1.0 : form ? 0.95 : hasHostname ? 0.8 : 0;

  let jobId: string | undefined;
  if (form) {
    const jobIdInput = form.querySelector<HTMLInputElement>(
      'input[name="job_id"], input[name="id"]',
    );
    if (jobIdInput?.value) {
      jobId = jobIdInput.value;
    }
  }

  if (
    !jobId &&
    config.jobIdRegex &&
    typeof window !== "undefined" &&
    window.location
  ) {
    const match = window.location.pathname.match(config.jobIdRegex);
    if (match?.[1]) {
      jobId = match[1];
    }
  }

  return {
    isDetected,
    platform: config.platform,
    confidence,
    formElement: form,
    jobId,
  };
};

/**
 * Shared functional factory for ATS extension connectors (Lever, Workday, etc.).
 */
export const createParameterizedAtsConnector = (
  config: AtsConnectorConfig,
  options: AtsConnectorOptions = {},
): AtsConnectorInstance => {
  const storageKey = options.storageKey ?? config.defaultStorageKey;
  const allowDuplicates = options.allowDuplicates ?? false;

  const isDuplicate = async (
    jobId: string,
    idempotencyKey?: string,
  ): Promise<boolean> => {
    if (allowDuplicates) return false;
    const records = await getSubmissionRecords(storageKey);
    return records.some(
      (record) =>
        record.jobId === jobId ||
        (Boolean(idempotencyKey) && record.idempotencyKey === idempotencyKey),
    );
  };

  const fill = async (
    root: ParentNode,
    payload: ConnectorFillPayload,
    options: ConnectorFillOptions = {},
  ): Promise<ConnectorFillResult> => {
    const isContinuation = options.isContinuation ?? false;
    const detection = detectConfiguredForm(config, root);
    if (!detection.isDetected || !detection.formElement) {
      return {
        success: false,
        detected: false,
        platform: config.platform,
        isDuplicate: false,
        filledFieldCount: 0,
        skippedFieldCount: 0,
        fields: [],
        idempotencyKey: payload.idempotencyKey,
        unfilledRequired: [],
        error: config.notFoundMessage,
      };
    }

    const targetJobId = payload.jobId || detection.jobId || "unknown-job";
    if (
      !isContinuation &&
      (await isDuplicate(targetJobId, payload.idempotencyKey))
    ) {
      return {
        success: false,
        detected: true,
        platform: config.platform,
        isDuplicate: true,
        filledFieldCount: 0,
        skippedFieldCount: 0,
        fields: [],
        idempotencyKey: payload.idempotencyKey,
        unfilledRequired: [],
        error: `Application duplicate blocked: job ${targetJobId} has already been submitted`,
      };
    }

    const detectedFields = detectFields(detection.formElement);
    const reports: FilledFieldReport[] = [];
    let filledCount = 0;
    let skippedCount = 0;

    for (const field of detectedFields) {
      if (isFillExcludedField(field)) continue;
      // Never change what the candidate typed on a step filled unasked.
      if (isContinuation && hasCandidateInput(field.element)) continue;

      const value = resolveProfileFieldValue(
        field,
        payload.profile,
        payload.answers,
      );
      if (!value) continue;

      if (field.element.value === value) {
        skippedCount++;
        reports.push({
          key: field.key,
          name: field.name,
          value,
          success: true,
        });
        continue;
      }

      const ok = fillField(field, value);
      if (ok) {
        filledCount++;
        reports.push({
          key: field.key,
          name: field.name,
          value,
          success: true,
        });
      } else {
        reports.push({
          key: field.key,
          name: field.name,
          value,
          success: false,
          error: "Failed to dispatch input events",
        });
      }
    }

    const unfilledRequired = detectedFields
      .filter(
        (field) =>
          field.required && !isFillExcludedField(field) && !field.element.value,
      )
      .map((field) => field.name);

    const submissionHash = await computeSubmissionHash(
      targetJobId,
      payload.profile.email,
      payload.idempotencyKey,
    );

    return {
      success: filledCount + skippedCount > 0,
      detected: true,
      platform: config.platform,
      isDuplicate: false,
      filledFieldCount: filledCount,
      skippedFieldCount: skippedCount,
      fields: reports,
      idempotencyKey: payload.idempotencyKey,
      submissionHash,
      unfilledRequired,
    };
  };

  const recordSubmission = async (
    jobId: string,
    idempotencyKey: string,
    submissionHash?: string,
  ): Promise<SubmissionRecord> => {
    const finalHash =
      submissionHash ||
      (await computeSubmissionHash(jobId, "", idempotencyKey));
    const record: SubmissionRecord = {
      jobId,
      idempotencyKey,
      submissionHash: finalHash,
      submittedAt: new Date().toISOString(),
      platform: config.platform,
    };
    const records = await getSubmissionRecords(storageKey);
    records.push(record);
    await saveSubmissionRecords(storageKey, records);
    return record;
  };

  const clearHistory = async (): Promise<void> => {
    await clearSubmissionRecords(storageKey);
  };

  return {
    detect: (root?: ParentNode) => detectConfiguredForm(config, root),
    isDuplicate,
    fill,
    recordSubmission,
    clearHistory,
  };
};
