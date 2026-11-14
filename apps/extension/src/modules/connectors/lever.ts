import {
  createParameterizedAtsConnector,
  detectConfiguredForm,
} from "./base-connector";
import { createMockLeverHtml } from "./detector";

import type {
  AtsConnectorConfig,
  AtsConnectorInstance,
  AtsConnectorOptions,
} from "./base-connector";

const LEVER_CONFIG: AtsConnectorConfig = {
  platform: "lever",
  defaultStorageKey: "nextjob.submissions.lever",
  formSelector:
    '#application-form, form[action*="lever.co"], .lever-ats form, form[action*="jobs.lever.co"]',
  hostnamePattern: /jobs\.(eu\.)?lever\.co/i,
  jobIdRegex: /\/([a-f0-9-]{8,})(?:\/apply)?$/i,
  notFoundMessage: "No Lever application form detected on page",
};

export const detectLeverForm = (root: ParentNode = document) =>
  detectConfiguredForm(LEVER_CONFIG, root);

/**
 * Functional Lever ATS Connector.
 */
export const createLeverConnector = (
  options: AtsConnectorOptions = {},
): AtsConnectorInstance =>
  createParameterizedAtsConnector(LEVER_CONFIG, options);

export { createMockLeverHtml };
