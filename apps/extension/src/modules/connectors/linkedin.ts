import {
  createParameterizedAtsConnector,
  detectConfiguredForm,
} from "./base-connector";
import { createMockLinkedinHtml } from "./detector";

import type {
  AtsConnectorConfig,
  AtsConnectorInstance,
  AtsConnectorOptions,
} from "./base-connector";

// shortcut: LinkedIn Easy Apply often renders inside an iframe under
// jobs.linkedin.com, so top-document DOM fill may not reach it; save-capture
// plus sidepanel guidance cover LinkedIn until this connector is upgraded.
const LINKEDIN_CONFIG: AtsConnectorConfig = {
  platform: "linkedin",
  defaultStorageKey: "nextjob.submissions.linkedin",
  formSelector:
    'div[data-test-modal] form, .jobs-easy-apply-modal form, form[action*="linkedin.com"]',
  hostnamePattern: /linkedin\.com/i,
  jobIdRegex: /\/jobs\/view\/([^/?]+)/i,
  notFoundMessage: "No LinkedIn Easy Apply form detected on page",
};

export const detectLinkedinForm = (root: ParentNode = document) =>
  detectConfiguredForm(LINKEDIN_CONFIG, root);

/**
 * Functional LinkedIn ATS Connector.
 */
export const createLinkedinConnector = (
  options: AtsConnectorOptions = {},
): AtsConnectorInstance =>
  createParameterizedAtsConnector(LINKEDIN_CONFIG, options);

export { createMockLinkedinHtml };
