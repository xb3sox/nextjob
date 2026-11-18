import { createMiddleware } from "hono/factory";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

/**
 * Largest request body any API route accepts. File uploads go straight to
 * storage through presigned URLs, so no route needs more than JSON. Routes
 * that need less (the guest preview) mount a tighter limit of their own.
 */
export const MAX_API_BODY_BYTES = 1024 * 1024;

const payloadTooLarge = () =>
  new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
    code: "error.payloadTooLarge",
    message: "Request body is too large.",
  });

/**
 * Global request body ceiling. Rejects with 413 `error.payloadTooLarge`
 * through the app's error handler, so the response has the same JSON shape
 * as every other API error.
 *
 * Same contract as `hono/body-limit`, with one difference. When the length
 * is unknown (no `Content-Length`, or chunked), the body is read with an
 * early abort and the request is rebuilt from its URL string. Hono's
 * version rebuilds it with `new Request(c.req.raw, init)`, which throws
 * "Failed to parse URL from [object Request]" for the request object
 * Next.js hands to route handlers. Next.js sends every DELETE that way (an
 * empty body stream, no `Content-Length`), so all DELETE routes failed
 * with 500.
 */
export const enforceApiBodyLimit = (maxSize: number = MAX_API_BODY_BYTES) =>
  createMiddleware(async (c, next) => {
    const raw = c.req.raw;
    if (!raw.body) {
      return next();
    }

    const contentLength = raw.headers.get("content-length");
    if (contentLength !== null && !raw.headers.has("transfer-encoding")) {
      if (Number.parseInt(contentLength, 10) > maxSize) {
        throw payloadTooLarge();
      }
      return next();
    }

    const reader = raw.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxSize) {
        await reader.cancel();
        throw payloadTooLarge();
      }
      chunks.push(value);
    }

    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }

    // Rebuilt from the URL string, not from `raw`, so it works whatever
    // Request implementation produced `raw`. Routes that read the raw body
    // (the auth handler, webhook signature checks) still can.
    c.req.raw = new Request(c.req.url, {
      method: raw.method,
      headers: raw.headers,
      body: size > 0 ? body : null,
      signal: raw.signal,
    });
    return next();
  });
