/**
 * The steps of sending one email, without any provider: build it, run the
 * caller's last check, hand it to the transport. Kept free of provider and
 * template imports so it can be tested on its own.
 */

/** Where a send stopped. Only a failure in "send" may have delivered it. */
export type EmailFailureStage = "render" | "check" | "send";

export interface SafeEmailError extends Error {
  name: "EmailSendError";
  /** A provider error code such as ECONNECTION, else EMAIL_SEND_FAILED. */
  code: string;
  stage: EmailFailureStage;
}

const SAFE_CODE = /^[A-Z][A-Z0-9_]{0,39}$/;

/**
 * An error that names the template, the stage and a provider code, and
 * nothing else. Provider errors can carry the recipient (in the message,
 * the SMTP response, the envelope or the rejected list), so none of the
 * original error is kept, not even as `cause`.
 */
export const toSafeEmailError = (
  template: string,
  stage: EmailFailureStage,
  error: unknown,
): SafeEmailError => {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    SAFE_CODE.test(error.code)
      ? error.code
      : "EMAIL_SEND_FAILED";
  const safe = new Error(`Email ${template} failed at ${stage} (${code})`);
  return Object.assign(safe, {
    name: "EmailSendError" as const,
    code,
    stage,
  });
};

export const isSafeEmailError = (error: unknown): error is SafeEmailError =>
  error instanceof Error &&
  error.name === "EmailSendError" &&
  "stage" in error &&
  (error.stage === "render" ||
    error.stage === "check" ||
    error.stage === "send");

export type DeliveryResult = { status: "sent" } | { status: "cancelled" };

/**
 * Builds the email, then asks `beforeSend` (if given) right before handing
 * it to the transport, so a check that depends on state that can change
 * (an opt-out, a new address) runs as late as possible. Throws only
 * SafeEmailError.
 */
export const deliverEmail = async <T>({
  template,
  render,
  beforeSend,
  transport,
}: {
  template: string;
  render: () => Promise<T>;
  beforeSend?: () => Promise<boolean>;
  transport: (rendered: T) => Promise<void>;
}): Promise<DeliveryResult> => {
  let rendered: T;
  try {
    rendered = await render();
  } catch (error) {
    throw toSafeEmailError(template, "render", error);
  }
  if (beforeSend) {
    let allowed: boolean;
    try {
      allowed = await beforeSend();
    } catch (error) {
      throw toSafeEmailError(template, "check", error);
    }
    if (!allowed) {
      return { status: "cancelled" };
    }
  }
  try {
    await transport(rendered);
  } catch (error) {
    throw toSafeEmailError(template, "send", error);
  }
  return { status: "sent" };
};
