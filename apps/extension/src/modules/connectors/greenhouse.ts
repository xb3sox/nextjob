import { findCustomAnswer, toAnswerKey } from "./custom-answers";
import {
  applyFieldValue,
  detectFields,
  isFillExcludedField,
  isNonFillableElement,
} from "./detector";
import {
  clearSubmissionRecords,
  getSubmissionRecords,
  saveSubmissionRecords,
} from "./submission-store";

import type {
  CandidateProfile,
  ConnectorDetectionResult,
  ConnectorFillPayload,
  ConnectorFillResult,
  FilledFieldReport,
  SubmissionRecord,
} from "./types";

export interface GreenhouseConnectorOptions {
  storageKey?: string;
  allowDuplicates?: boolean;
}

export interface GreenhouseConnectorInstance {
  detect: (root?: ParentNode) => ConnectorDetectionResult;
  isDuplicate: (jobId: string, idempotencyKey?: string) => Promise<boolean>;
  fill: (
    root: ParentNode,
    payload: ConnectorFillPayload,
  ) => Promise<ConnectorFillResult>;
  recordSubmission: (
    jobId: string,
    idempotencyKey: string,
    submissionHash?: string,
  ) => Promise<SubmissionRecord>;
  clearHistory: () => Promise<void>;
}

const DEFAULT_STORAGE_KEY = "nextjob.submissions.greenhouse";

const getLabelText = (el: HTMLElement): string => {
  if (el.id && el.ownerDocument) {
    // CSS.escape: a page-controlled id containing quotes would throw.
    const label = el.ownerDocument.querySelector(
      `label[for="${CSS.escape(el.id)}"]`,
    );
    if (label?.textContent) {
      return label.textContent.trim();
    }
  }
  const parentLabel = el.closest("label");
  if (parentLabel?.textContent) {
    return parentLabel.textContent.trim();
  }
  return "";
};

// Select/Yes-No handling and event dispatch are shared with detector.fillField
// via applyFieldValue; only the skip-if-unchanged semantics are local here.
const fillElement = (
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): { success: boolean; skipped?: boolean; error?: string } => {
  if (element.value === value) {
    return { success: true, skipped: true };
  }
  const outcome = applyFieldValue(element, value);
  return outcome.ok
    ? { success: true, skipped: false }
    : { success: false, error: outcome.error };
};

const computeSubmissionHash = async (
  jobId: string,
  email: string,
  idempotencyKey: string,
): Promise<string> => {
  const raw = `${jobId}:${email}:${idempotencyKey}`;
  const msgBuffer = new TextEncoder().encode(raw);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return hashHex;
};

const resolveFieldMappings = (
  form: HTMLFormElement,
  profile: CandidateProfile,
  customAnswers?: Record<string, string>,
): Array<{
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  key: string;
  name: string;
  value: string;
}> => {
  const mappings: Array<{
    element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    key: string;
    name: string;
    value: string;
  }> = [];

  const inputs = Array.from(
    form.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select',
    ),
  );

  for (const el of inputs) {
    if (isNonFillableElement(el)) {
      continue;
    }

    const id = (el.id || "").toLowerCase();
    const name = (el.name || "").toLowerCase();
    const auto = (el.autocomplete || "").toLowerCase();
    const labelText = getLabelText(el).toLowerCase();
    const fieldDesc = `${id} ${name} ${auto} ${labelText}`;

    if (
      (auto === "given-name" ||
        fieldDesc.includes("first_name") ||
        fieldDesc.includes("firstname")) &&
      profile.firstName
    ) {
      mappings.push({
        element: el,
        key: "firstName",
        name: el.name || el.id,
        value: profile.firstName,
      });
      continue;
    }

    if (
      (auto === "family-name" ||
        fieldDesc.includes("last_name") ||
        fieldDesc.includes("lastname")) &&
      profile.lastName
    ) {
      mappings.push({
        element: el,
        key: "lastName",
        name: el.name || el.id,
        value: profile.lastName,
      });
      continue;
    }

    if (
      (auto === "email" ||
        el.type === "email" ||
        fieldDesc.includes("email")) &&
      profile.email
    ) {
      mappings.push({
        element: el,
        key: "email",
        name: el.name || el.id,
        value: profile.email,
      });
      continue;
    }

    if (
      (auto === "tel" || el.type === "tel" || fieldDesc.includes("phone")) &&
      profile.phone
    ) {
      mappings.push({
        element: el,
        key: "phone",
        name: el.name || el.id,
        value: profile.phone,
      });
      continue;
    }

    if (fieldDesc.includes("linkedin") && profile.linkedin) {
      mappings.push({
        element: el,
        key: "linkedin",
        name: el.name || el.id,
        value: profile.linkedin,
      });
      continue;
    }

    if (fieldDesc.includes("github") && profile.github) {
      mappings.push({
        element: el,
        key: "github",
        name: el.name || el.id,
        value: profile.github,
      });
      continue;
    }

    if (
      (fieldDesc.includes("portfolio") || fieldDesc.includes("website")) &&
      profile.portfolio
    ) {
      mappings.push({
        element: el,
        key: "portfolio",
        name: el.name || el.id,
        value: profile.portfolio,
      });
      continue;
    }

    if (
      (fieldDesc.includes("authorized to work") ||
        fieldDesc.includes("work authorization") ||
        fieldDesc.includes("legally authorized")) &&
      profile.workAuthorization
    ) {
      const val = profile.workAuthorization === "yes" ? "1" : "0";
      mappings.push({
        element: el,
        key: "workAuthorization",
        name: el.name || el.id,
        value: val,
      });
      continue;
    }

    if (
      (fieldDesc.includes("sponsorship") ||
        fieldDesc.includes("require sponsorship") ||
        fieldDesc.includes("visa")) &&
      profile.sponsorship
    ) {
      const val = profile.sponsorship === "yes" ? "1" : "0";
      mappings.push({
        element: el,
        key: "sponsorship",
        name: el.name || el.id,
        value: val,
      });
      continue;
    }

    // Exact category match on the field's name, id or label (see
    // custom-answers.ts); never a substring of a longer question.
    const customValue = findCustomAnswer([name, id, labelText], {
      ...profile.customAnswers,
      ...customAnswers,
    });
    if (customValue) {
      mappings.push({
        element: el,
        key: `custom:${toAnswerKey(labelText || name || id)}`,
        name: el.name || el.id,
        value: customValue,
      });
    }
  }

  return mappings;
};

export const detectGreenhouseForm = (
  root: ParentNode = document,
): ConnectorDetectionResult => {
  const form = root.querySelector<HTMLFormElement>(
    '#application_form, form[action*="greenhouse.io"], form[action*="boards.greenhouse.io"], #dev-application-form',
  );

  const isUrlGreenhouse =
    typeof window !== "undefined" &&
    Boolean(window.location) &&
    /boards\.(eu\.)?greenhouse\.io/i.test(window.location.hostname);

  const isDetected = Boolean(form || isUrlGreenhouse);
  const confidence =
    form && isUrlGreenhouse ? 1.0 : form ? 0.95 : isUrlGreenhouse ? 0.8 : 0;

  let jobId: string | undefined;
  if (form) {
    const jobIdInput = form.querySelector<HTMLInputElement>(
      'input[name="job_id"], input[name="id"]',
    );
    if (jobIdInput?.value) {
      jobId = jobIdInput.value;
    }
  }

  if (!jobId && typeof window !== "undefined" && window.location) {
    const match = window.location.pathname.match(/\/jobs\/(\d+)/);
    if (match?.[1]) {
      jobId = match[1];
    }
  }

  return {
    isDetected,
    platform: "greenhouse",
    confidence,
    formElement: form,
    jobId,
  };
};

/**
 * Functional Greenhouse ATS Connector (replaces class GreenhouseConnector per TurboStarter rules).
 */
export const createGreenhouseConnector = (
  options: GreenhouseConnectorOptions = {},
): GreenhouseConnectorInstance => {
  const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
  const allowDuplicates = options.allowDuplicates ?? false;

  const isDuplicate = async (
    jobId: string,
    idempotencyKey?: string,
  ): Promise<boolean> => {
    if (allowDuplicates) {
      return false;
    }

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
  ): Promise<ConnectorFillResult> => {
    const detection = detectGreenhouseForm(root);

    if (!detection.isDetected || !detection.formElement) {
      return {
        success: false,
        detected: false,
        platform: "greenhouse",
        isDuplicate: false,
        filledFieldCount: 0,
        skippedFieldCount: 0,
        fields: [],
        idempotencyKey: payload.idempotencyKey,
        unfilledRequired: [],
        error: "No Greenhouse application form detected on page",
      };
    }

    const targetJobId = payload.jobId || detection.jobId || "unknown-job";

    if (await isDuplicate(targetJobId, payload.idempotencyKey)) {
      return {
        success: false,
        detected: true,
        platform: "greenhouse",
        isDuplicate: true,
        filledFieldCount: 0,
        skippedFieldCount: 0,
        fields: [],
        idempotencyKey: payload.idempotencyKey,
        unfilledRequired: [],
        error: `Application duplicate blocked: job ${targetJobId} has already been submitted`,
      };
    }

    const form = detection.formElement;
    const filledReports: FilledFieldReport[] = [];
    let filledCount = 0;
    let skippedCount = 0;

    const fieldsToFill = resolveFieldMappings(
      form,
      payload.profile,
      payload.answers,
    );

    for (const mapping of fieldsToFill) {
      const result = fillElement(mapping.element, mapping.value);
      if (result.success) {
        if (result.skipped) {
          skippedCount++;
        } else {
          filledCount++;
        }
        filledReports.push({
          key: mapping.key,
          name: mapping.name,
          value: mapping.value,
          success: true,
        });
      } else {
        filledReports.push({
          key: mapping.key,
          name: mapping.name,
          value: mapping.value,
          success: false,
          error: result.error,
        });
      }
    }

    const unfilledRequired = detectFields(form)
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
      platform: "greenhouse",
      isDuplicate: false,
      filledFieldCount: filledCount,
      skippedFieldCount: skippedCount,
      fields: filledReports,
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
      platform: "greenhouse",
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
    detect: detectGreenhouseForm,
    isDuplicate,
    fill,
    recordSubmission,
    clearHistory,
  };
};
