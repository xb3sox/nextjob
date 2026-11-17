import { bodyLimit } from "hono/body-limit";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

/**
 * Largest request body any API route accepts. File uploads go straight to
 * storage through presigned URLs, so no route needs more than JSON. Routes
 * that need less (the guest preview) mount a tighter `bodyLimit` of their own.
 */
export const MAX_API_BODY_BYTES = 1024 * 1024;

/**
 * Global request body ceiling. Rejects with 413 `error.payloadTooLarge`
 * through the app's error handler, so the response has the same JSON shape
 * as every other API error.
 */
export const enforceApiBodyLimit = (maxSize: number = MAX_API_BODY_BYTES) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
        code: "error.payloadTooLarge",
        message: "Request body is too large.",
      });
    },
  });
