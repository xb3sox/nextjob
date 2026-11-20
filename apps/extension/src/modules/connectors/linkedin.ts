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

// Easy Apply renders in a modal, on some pages inside an iframe; the
// content script runs in every frame and waits for the modal there (#366).
const LINKEDIN_CONFIG: AtsConnectorConfig = {
  platform: "linkedin",
  defaultStorageKey: "nextjob.submissions.linkedin",
  formSelector:
    'div[data-test-modal] form, .jobs-easy-apply-modal form, [data-test-modal-id="easy-apply-modal"] form, form[action*="linkedin.com"]',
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
