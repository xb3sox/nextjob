import { HttpStatusCode } from "@workspace/shared/constants";

export type PrepareApplicationFailure =
  | { readonly kind: "verifiedFactsRequired" }
  | { readonly kind: "quota"; readonly remaining: number | null }
  | { readonly kind: "unexpected" };

export const getPrepareApplicationFailure = async (
  response: Response,
): Promise<PrepareApplicationFailure> => {
  const { status } = response;
  if (
    status !== HttpStatusCode.PAYMENT_REQUIRED &&
    status !== HttpStatusCode.UNPROCESSABLE_ENTITY
  ) {
    return { kind: "unexpected" };
  }

  const body: unknown = await response.json().catch(() => null);

  if (status === HttpStatusCode.PAYMENT_REQUIRED) {
    const remaining =
      typeof body === "object" && body !== null && "remaining" in body
        ? body.remaining
        : null;
    return {
      kind: "quota",
      remaining:
        typeof remaining === "number" &&
        Number.isSafeInteger(remaining) &&
        remaining >= 0
          ? remaining
          : null,
    };
  }

  if (
    typeof body === "object" &&
    body !== null &&
    "code" in body &&
    body.code === "error.verifiedFactsRequired"
  ) {
    return { kind: "verifiedFactsRequired" };
  }

  return { kind: "unexpected" };
};
