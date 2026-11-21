/**
 * The server refuses processing endpoints with 403 and this code until the
 * candidate has agreed to data processing. The dashboard already shows one
 * notice that leads them to that choice, so a screen's own query should not
 * add a generic red "could not load" banner on top of it.
 */
const CONSENT_REQUIRED_CODE = "error.consentRequired";

export class ConsentRequiredError extends Error {
  constructor() {
    super("consent-required");
    this.name = "ConsentRequiredError";
  }
}

/** Throws ConsentRequiredError for the consent refusal; otherwise does nothing. */
export const throwIfConsentRequired = async (
  response: Response,
): Promise<void> => {
  if (response.status !== 403) return;

  // Clone so the caller can still read the body.
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);

  if (
    typeof body === "object" &&
    body !== null &&
    "code" in body &&
    body.code === CONSENT_REQUIRED_CODE
  ) {
    throw new ConsentRequiredError();
  }
};
