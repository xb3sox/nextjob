import {
  createParameterizedAtsConnector,
  detectConfiguredForm,
} from "./base-connector";
import { createMockIndeedHtml } from "./detector";

import type {
  AtsConnectorConfig,
  AtsConnectorInstance,
  AtsConnectorOptions,
} from "./base-connector";

const INDEED_CONFIG: AtsConnectorConfig = {
  platform: "indeed",
  defaultStorageKey: "nextjob.submissions.indeed",
  formSelector:
    'form#application-form, form[name="applicationForm"], form.iaform, form.indeed-apply-form',
  hostnamePattern: /indeed\.com/i,
  notFoundMessage: "No Indeed application form detected on page",
};

export const detectIndeedForm = (root: ParentNode = document) =>
  detectConfiguredForm(INDEED_CONFIG, root);

/**
 * Functional Indeed ATS Connector.
 */
export const createIndeedConnector = (
  options: AtsConnectorOptions = {},
): AtsConnectorInstance =>
  createParameterizedAtsConnector(INDEED_CONFIG, options);

export { createMockIndeedHtml };
