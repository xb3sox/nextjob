import {
  CONTACT_FIELD_KEYS,
  classifyContactField,
  mayFillContactField,
} from "./contact-fields";
import { findCustomAnswer } from "./custom-answers";

import type {
  AtsPlatform,
  CandidateProfile,
  DetectedField,
  FillResult,
  StandardFieldKey,
  SyntheticTestReport,
} from "./types";

/** The Easy Apply modal, wherever LinkedIn renders it. */
export const LINKEDIN_EASY_APPLY_SELECTOR =
  '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"]';

export const detectPlatform = (root: ParentNode = document): AtsPlatform => {
  // Hostname checks first: Indeed's apply form uses the same `#application-form`
  // id that the Lever branch below would otherwise claim.
  if (
    typeof window !== "undefined" &&
    window.location.hostname.includes("linkedin.com")
  ) {
    return "linkedin";
  }
  if (
    typeof window !== "undefined" &&
    window.location.hostname.includes("indeed.com")
  ) {
    return "indeed";
  }
  // An Easy Apply modal in an about:blank iframe has no address to go by.
  if (root.querySelector(LINKEDIN_EASY_APPLY_SELECTOR)) {
    return "linkedin";
  }
  if (
    root.querySelector(
      '#application_form, [action*="greenhouse.io"], [id*="greenhouse"]',
    )
  ) {
    return "greenhouse";
  }
  if (
    root.querySelector(
      '#application-form, [action*="lever.co"], .lever-ats, [name^="urls["]',
    )
  ) {
    return "lever";
  }
  if (
    root.querySelector(
      '[data-automation-id*="workday"], [data-automation-id*="applyForm"]',
    )
  ) {
    return "workday";
  }
  if (
    root.querySelector(
      '[action*="ashbyhq.com"], [id*="ashby"], [class*="ashby"]',
    ) ||
    (typeof window !== "undefined" &&
      window.location.hostname.includes("ashbyhq.com"))
  ) {
    return "ashby";
  }
  return "generic";
};

// Strict cues for full-name fields: bare `includes("name")` matched company
// names and other name-bearing labels, so only exact normalized matches
// (plus autocomplete="name") qualify now.
const FULL_NAME_CUES = new Set([
  "name",
  "full name",
  "fullname",
  "your name",
  "your full name",
  "legal name",
  "full legal name",
]);

const normalizeCueText = (value: string): string =>
  value
    .replace(/[*:]+$/, "")
    .trim()
    .toLowerCase()
    .replace(/[_\-\s]+/g, " ")
    .trim();

/**
 * The visible label of a form control: `label[for=id]`, an enclosing
 * label, or a sibling label, in that order. Original case and spacing.
 */
export const readFieldLabel = (el: HTMLElement): string => {
  if (el.id && el.ownerDocument) {
    // CSS.escape: a page-controlled id containing quotes would throw and
    // crash the whole field-detection pass.
    const label = el.ownerDocument.querySelector(
      `label[for="${CSS.escape(el.id)}"]`,
    );
    if (label?.textContent) {
      return label.textContent.trim();
    }
  }
  const enclosing = el.closest("label")?.textContent;
  if (enclosing) {
    return enclosing.trim();
  }
  return el.parentElement?.querySelector("label")?.textContent?.trim() ?? "";
};

const resolveFieldKey = (
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): {
  key: StandardFieldKey | "custom";
  confidence: number;
} => {
  const name = (el.name || "").toLowerCase();
  const id = (el.id || "").toLowerCase();
  const auto = (el.autocomplete || "").toLowerCase();
  const placeholder = (
    "placeholder" in el && typeof el.placeholder === "string"
      ? el.placeholder
      : ""
  ).toLowerCase();
  const automationId = (
    el.getAttribute("data-automation-id") || ""
  ).toLowerCase();

  const labelText = readFieldLabel(el).toLowerCase();

  const text = `${name} ${id} ${auto} ${placeholder} ${automationId} ${labelText}`;

  if (
    auto === "given-name" ||
    text.includes("first_name") ||
    text.includes("firstname") ||
    text.includes("first name")
  ) {
    return { key: "firstName", confidence: 0.95 };
  }
  if (
    auto === "family-name" ||
    text.includes("last_name") ||
    text.includes("lastname") ||
    text.includes("last name")
  ) {
    return { key: "lastName", confidence: 0.95 };
  }
  if (
    auto === "name" ||
    [name, id, auto, placeholder, automationId, labelText].some((part) =>
      FULL_NAME_CUES.has(normalizeCueText(part)),
    )
  ) {
    return { key: "fullName", confidence: 0.9 };
  }
  if (auto === "email" || el.type === "email" || text.includes("email")) {
    return { key: "email", confidence: 0.95 };
  }
  // Phone and profile links: whole-word, candidate-only matching (see
  // contact-fields.ts). Raw attributes keep camelCase word boundaries.
  const contactKey = classifyContactField({
    identifiers: [
      el.name,
      el.id,
      el.getAttribute("data-automation-id") ?? "",
      readFieldLabel(el),
    ],
    autocomplete: el.autocomplete || "",
    inputType: el.type,
  });
  if (contactKey) {
    return { key: contactKey, confidence: 0.95 };
  }
  if (
    text.includes("authorized") ||
    text.includes("authorization") ||
    text.includes("work_auth")
  ) {
    return { key: "workAuthorization", confidence: 0.85 };
  }
  if (text.includes("sponsor") || text.includes("sponsorship")) {
    return { key: "sponsorship", confidence: 0.85 };
  }

  return { key: "custom", confidence: 0.5 };
};

export const detectFields = (
  container: ParentNode = document,
): DetectedField[] => {
  const elements = Array.from(
    container.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select',
    ),
  );

  return elements.map((el) => {
    const { key, confidence } = resolveFieldKey(el);
    return {
      element: el,
      key,
      name:
        el.name || el.id || el.getAttribute("data-automation-id") || "unnamed",
      id: el.id,
      label: readFieldLabel(el),
      type: el.type || "select",
      required: el.required || el.getAttribute("aria-required") === "true",
      confidence,
    };
  });
};

// Yes/No option matching shared by every fill path. Word-boundary prefixes
// keep "Yes, I am" matching while avoiding false hits like "North" for "no".
const matchesBooleanOptionText = (
  text: string,
  affirmative: boolean,
): boolean => {
  const normalized = text.trim().toLowerCase();
  if (affirmative) {
    return (
      /^(?:y|yes|true|1|si|sí|oui|ja)\b/.test(normalized) ||
      ["是", "はい", "对"].includes(normalized)
    );
  }
  return (
    /^(?:n|no|false|0|non|nein|nej)\b/.test(normalized) ||
    ["否", "いいえ", "不对"].includes(normalized)
  );
};

const findSelectOption = (
  element: HTMLSelectElement,
  value: string,
): HTMLOptionElement | null => {
  const options = Array.from(element.options);
  const byValue = options.find((opt) => opt.value === value);
  if (byValue) {
    return byValue;
  }
  if (value === "1" || value === "0") {
    // Boolean payloads ("1"/"0") must not fall through to a substring match —
    // "1" would otherwise match option texts like "Option 1".
    return (
      options.find((opt) =>
        matchesBooleanOptionText(opt.text, value === "1"),
      ) ?? null
    );
  }
  const lowered = value.toLowerCase();
  return (
    options.find((opt) => opt.text.toLowerCase().includes(lowered)) ?? null
  );
};

export interface FillElementOutcome {
  ok: boolean;
  error?: string;
}

/**
 * Single element-level fill implementation shared by detector.fillField and
 * the standalone Greenhouse connector (keeps Yes/No select handling in one
 * place).
 */
export const applyFieldValue = (
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): FillElementOutcome => {
  try {
    if (element instanceof HTMLSelectElement) {
      const match = findSelectOption(element, value);
      if (match) {
        element.value = match.value;
      } else {
        element.value = value;
      }
    } else {
      element.value = value;
    }

    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.dispatchEvent(new Event("blur", { bubbles: true }));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

export const fillField = (field: DetectedField, value: string): boolean => {
  return applyFieldValue(field.element, value).ok;
};

// Input types that cannot receive text values: file uploads need manual user
// interaction; checkbox/radio state is driven by checked, not value.
const NON_FILLABLE_INPUT_TYPES = new Set(["file", "checkbox", "radio"]);

export const isNonFillableElement = (
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): boolean =>
  element instanceof HTMLInputElement &&
  NON_FILLABLE_INPUT_TYPES.has(element.type);

export const isFillExcludedField = (field: DetectedField): boolean =>
  isNonFillableElement(field.element) ||
  // The candidate's contact details never overwrite a filled field.
  (CONTACT_FIELD_KEYS.has(field.key) && !mayFillContactField(field.element));

export const detectRequiredFileInputs = (
  container: ParentNode = document,
): HTMLInputElement[] =>
  Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="file"]'),
  ).filter((el) => el.required || el.getAttribute("aria-required") === "true");

export const runSyntheticAtsFill = (
  container: ParentNode,
  profile: CandidateProfile,
): SyntheticTestReport => {
  const logs: string[] = [];
  const platform = detectPlatform(container);
  logs.push(`[DETECTOR] Detected ATS platform: ${platform}`);

  const detectedFields = detectFields(container);
  logs.push(
    `[DETECTOR] Scanned ${detectedFields.length} interactive input fields`,
  );

  const results: FillResult[] = [];
  let filledCount = 0;

  for (const field of detectedFields) {
    if (isFillExcludedField(field)) {
      logs.push(
        `[FILL:SKIPPED] ${field.key} (${field.name}) -> Non-fillable input type (file/checkbox/radio)`,
      );
      continue;
    }

    let valueToFill = "";

    switch (field.key) {
      case "firstName":
        valueToFill = profile.firstName;
        break;
      case "lastName":
        valueToFill = profile.lastName;
        break;
      case "fullName":
        valueToFill = profile.fullName;
        break;
      case "email":
        valueToFill = profile.email;
        break;
      case "phone":
        valueToFill = profile.phone;
        break;
      case "linkedin":
        valueToFill = profile.linkedin ?? "";
        break;
      case "github":
        valueToFill = profile.github ?? "";
        break;
      case "portfolio":
        valueToFill = profile.portfolio ?? "";
        break;
      case "workAuthorization":
        valueToFill = profile.workAuthorization === "yes" ? "1" : "0";
        break;
      case "sponsorship":
        valueToFill = profile.sponsorship === "yes" ? "1" : "0";
        break;
      case "custom":
      case "resume":
        valueToFill = findCustomAnswer(
          [field.name, field.id, field.label],
          profile.customAnswers,
        );
        break;
    }

    if (valueToFill) {
      const success = fillField(field, valueToFill);
      if (success) {
        filledCount++;
        logs.push(
          // Field and length only: values are personal data.
          `[FILL:SUCCESS] ${field.key} (${field.name}) -> ${valueToFill.length} chars`,
        );
        results.push({
          fieldKey: field.key,
          name: field.name,
          success: true,
          value: valueToFill,
        });
      } else {
        logs.push(`[FILL:FAILED] ${field.key} (${field.name})`);
        results.push({
          fieldKey: field.key,
          name: field.name,
          success: false,
          value: valueToFill,
          error: "Dispatch failed",
        });
      }
    } else {
      logs.push(
        `[FILL:SKIPPED] ${field.key} (${field.name}) -> No profile value`,
      );
    }
  }

  const unfilledRequired = detectedFields
    .filter(
      (field) =>
        field.required && !isFillExcludedField(field) && !field.element.value,
    )
    .map((field) => field.name);

  logs.push(
    `[REPORT] Platform: ${platform} | Detected: ${detectedFields.length} | Filled: ${filledCount} | Unfilled required: ${unfilledRequired.length}`,
  );

  return {
    platform,
    detectedCount: detectedFields.length,
    filledCount,
    unfilledRequired,
    results,
    logs,
  };
};

export const createMockGreenhouseHtml = (): string => `
  <div id="wrapper">
    <form id="application_form" action="https://boards.greenhouse.io/apply" method="POST">
      <div class="field">
        <label for="first_name">First Name <span class="asterisk">*</span></label>
        <input type="text" id="first_name" name="job_application[first_name]" autocomplete="given-name" required />
      </div>
      <div class="field">
        <label for="last_name">Last Name <span class="asterisk">*</span></label>
        <input type="text" id="last_name" name="job_application[last_name]" autocomplete="family-name" required />
      </div>
      <div class="field">
        <label for="email">Email <span class="asterisk">*</span></label>
        <input type="email" id="email" name="job_application[email]" autocomplete="email" required />
      </div>
      <div class="field">
        <label for="phone">Phone <span class="asterisk">*</span></label>
        <input type="tel" id="phone" name="job_application[phone]" autocomplete="tel" required />
      </div>
      <div class="field">
        <label for="job_application_answers_attributes_0_text_value">LinkedIn Profile</label>
        <input type="url" id="job_application_answers_attributes_0_text_value" name="job_application[answers_attributes][0][text_value]" />
      </div>
      <div class="field">
        <label for="job_application_answers_attributes_1_text_value">GitHub URL</label>
        <input type="url" id="job_application_answers_attributes_1_text_value" name="job_application[answers_attributes][1][text_value]" />
      </div>
      <div class="field">
        <label for="job_application_answers_attributes_2_boolean_value">Are you legally authorized to work in the United States?</label>
        <select id="job_application_answers_attributes_2_boolean_value" name="job_application[answers_attributes][2][boolean_value]">
          <option value="">-- Please select --</option>
          <option value="1">Yes</option>
          <option value="0">No</option>
        </select>
      </div>
      <button type="submit" id="submit_app">Submit Application</button>
    </form>
  </div>
`;

export const createMockLeverHtml = (): string => `
  <div class="application-page lever-ats">
    <form id="application-form" action="https://jobs.lever.co/company/job/apply" method="POST">
      <input type="text" name="name" placeholder="Full name" autocomplete="name" required />
      <input type="email" name="email" placeholder="Email" autocomplete="email" required />
      <input type="tel" name="phone" placeholder="Phone" autocomplete="tel" required />
      <input type="url" name="urls[LinkedIn]" placeholder="LinkedIn URL" />
      <input type="url" name="urls[GitHub]" placeholder="GitHub URL" />
      <input type="url" name="urls[Portfolio]" placeholder="Portfolio URL" />
      <textarea name="comments" placeholder="Additional information"></textarea>
      <button type="submit">Submit application</button>
    </form>
  </div>
`;

export const createMockWorkdayHtml = (): string => `
  <div data-automation-id="workday-application">
    <form data-automation-id="applyForm">
      <div data-automation-id="legalNameSection_firstName">
        <label>First Name</label>
        <input type="text" data-automation-id="firstNameInput" name="firstName" required />
      </div>
      <div data-automation-id="legalNameSection_lastName">
        <label>Last Name</label>
        <input type="text" data-automation-id="lastNameInput" name="lastName" required />
      </div>
      <div data-automation-id="contactInfoSection_email">
        <label>Email Address</label>
        <input type="email" data-automation-id="emailInput" name="email" required />
      </div>
      <div data-automation-id="contactInfoSection_phone">
        <label>Phone Number</label>
        <input type="tel" data-automation-id="phoneInput" name="phone" required />
      </div>
      <div data-automation-id="socialSection_linkedin">
        <label>LinkedIn</label>
        <input type="url" data-automation-id="linkedinInput" name="linkedin" />
      </div>
      <button type="button" data-automation-id="bottom-navigation-next-button">Next</button>
    </form>
  </div>
`;

export const createMockAshbyHtml = (): string => `
  <div class="ashby-application-form">
    <form data-qa="application-form" action="https://jobs.ashbyhq.com/company/job/apply" method="POST">
      <label for="ashby-name">Full Name</label>
      <input type="text" id="ashby-name" name="name" autocomplete="name" required />
      <label for="ashby-email">Email</label>
      <input type="email" id="ashby-email" name="email" autocomplete="email" required />
      <label for="ashby-phone">Phone</label>
      <input type="tel" id="ashby-phone" name="phone" autocomplete="tel" />
      <label for="ashby-linkedin">LinkedIn Profile</label>
      <input type="url" id="ashby-linkedin" name="linkedinUrl" />
      <label for="ashby-resume">Resume</label>
      <input type="file" id="ashby-resume" name="resume" />
      <button type="submit">Submit Application</button>
    </form>
  </div>
`;

export const createMockLinkedinHtml = (): string => `
  <div class="jobs-easy-apply-modal" data-test-modal="">
    <form data-test-modal="">
      <label for="li-first-name">First name</label>
      <input type="text" id="li-first-name" name="firstName" autocomplete="given-name" required />
      <label for="li-last-name">Last name</label>
      <input type="text" id="li-last-name" name="lastName" autocomplete="family-name" required />
      <label for="li-email">Email address</label>
      <input type="email" id="li-email" name="email" autocomplete="email" required />
      <label for="li-phone">Mobile phone number</label>
      <input type="tel" id="li-phone" name="phoneNumber" autocomplete="tel" />
      <button type="submit">Submit application</button>
    </form>
  </div>
`;

export const createMockIndeedHtml = (): string => `
  <div class="indeed-apply-container">
    <form name="applicationForm" class="iaform indeed-apply-form" action="https://www.indeed.com/apply" method="POST">
      <label for="indeed-name">Full name</label>
      <input type="text" id="indeed-name" name="name" autocomplete="name" required />
      <label for="indeed-email">Email</label>
      <input type="email" id="indeed-email" name="email" autocomplete="email" required />
      <label for="indeed-phone">Phone</label>
      <input type="tel" id="indeed-phone" name="phone" autocomplete="tel" />
      <label for="indeed-linkedin">LinkedIn profile</label>
      <input type="url" id="indeed-linkedin" name="linkedinUrl" />
      <label for="indeed-resume">Resume</label>
      <input type="file" id="indeed-resume" name="resume" />
      <button type="submit">Submit your application</button>
    </form>
  </div>
`;
