import {
  createParameterizedAtsConnector,
  detectConfiguredForm,
} from "./base-connector";
import { createMockWorkdayHtml } from "./detector";

import type {
  AtsConnectorConfig,
  AtsConnectorInstance,
  AtsConnectorOptions,
} from "./base-connector";

const WORKDAY_CONFIG: AtsConnectorConfig = {
  platform: "workday",
  defaultStorageKey: "nextjob.submissions.workday",
  formSelector:
    'form[data-automation-id*="applyForm"], [data-automation-id*="workday"] form',
  hostnamePattern: /myworkdayjobs\.com/i,
  jobIdRegex: /\/job\/([^/]+)/i,
  notFoundMessage: "No Workday application form detected on page",
};

export const detectWorkdayForm = (root: ParentNode = document) =>
  detectConfiguredForm(WORKDAY_CONFIG, root);

/**
 * Functional Workday ATS Connector.
 */
export const createWorkdayConnector = (
  options: AtsConnectorOptions = {},
): AtsConnectorInstance =>
  createParameterizedAtsConnector(WORKDAY_CONFIG, options);

export { createMockWorkdayHtml };
