import {
  createParameterizedAtsConnector,
  detectConfiguredForm,
} from "./base-connector";
import { createMockAshbyHtml } from "./detector";

import type {
  AtsConnectorConfig,
  AtsConnectorInstance,
  AtsConnectorOptions,
} from "./base-connector";

const ASHBY_CONFIG: AtsConnectorConfig = {
  platform: "ashby",
  defaultStorageKey: "nextjob.submissions.ashby",
  formSelector:
    'form[action*="ashbyhq.com"], form[data-qa="application-form"], [data-qa="application-form"] form, .ashby-application-form form',
  hostnamePattern: /jobs\.ashbyhq\.com/i,
  // Ashby posting URLs are jobs.ashbyhq.com/<company>/<jobId>; the trailing
  // segment is the stable posting identifier (matched against pathname).
  jobIdRegex: /\/([^/]+)$/i,
  notFoundMessage: "No Ashby application form detected on page",
};

export const detectAshbyForm = (root: ParentNode = document) =>
  detectConfiguredForm(ASHBY_CONFIG, root);

/**
 * Functional Ashby ATS Connector.
 */
export const createAshbyConnector = (
  options: AtsConnectorOptions = {},
): AtsConnectorInstance =>
  createParameterizedAtsConnector(ASHBY_CONFIG, options);

export { createMockAshbyHtml };
