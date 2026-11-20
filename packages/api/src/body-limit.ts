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

/** A Content-Length value as RFC 9110 allows it: digits only. */
const CANONICAL_LENGTH = /^\d+$/;

/**
 * Global request body ceiling. Rejects with 413 `error.payloadTooLarge`
 * through the app's error handler, so the response has the same JSON shape
 * as every other API error.
 *
 * - A declared `Content-Length` over the limit is rejected before reading.
 * - Every accepted body is still counted as it is read, with an early abort,
 *   so a missing, malformed or understated length cannot carry more than
 *   the limit. Bodies here are at most 1 MiB of JSON, so reading them up
 *   front costs little.
 * - The request is rebuilt from its URL string. `hono/body-limit` rebuilds
 *   it with `new Request(c.req.raw, init)`, which throws "Failed to parse
 *   URL from [object Request]" for the request object Next.js hands to
 *   route handlers; every DELETE (an empty body stream, no Content-Length)
 *   failed with 500 that way. The raw body stays readable for the auth
 *   handler and webhook signature checks.
 */
export const enforceApiBodyLimit = (maxSize: number = MAX_API_BODY_BYTES) =>
  createMiddleware(async (c, next) => {
    const raw = c.req.raw;
    if (!raw.body) {
      return next();
    }

    const declared = raw.headers.get("content-length");
    if (
      declared !== null &&
      CANONICAL_LENGTH.test(declared) &&
      Number(declared) > maxSize
    ) {
      throw payloadTooLarge();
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

    // The measured body replaces the stream; Content-Length now states its
    // real size whatever the client declared.
    const headers = new Headers(raw.headers);
    headers.delete("transfer-encoding");
    if (size > 0) {
      headers.set("content-length", String(size));
    } else {
      headers.delete("content-length");
    }
    c.req.raw = new Request(c.req.url, {
      method: raw.method,
      headers,
      body: size > 0 ? body : null,
      signal: raw.signal,
    });
    return next();
  });
