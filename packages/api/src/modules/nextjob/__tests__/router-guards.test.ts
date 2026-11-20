import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { getStatusCode, HttpException } from "@workspace/shared/utils";

import { enforceApiBodyLimit, MAX_API_BODY_BYTES } from "../../../body-limit";
import { MAX_CAREER_IMPORT_CHARS } from "../../../schema/nextjob";
import { updateCandidateConsent } from "../privacy-service";
import { nextjobRouter } from "../router";
import { resetStoreForTesting } from "../store";

const auth = vi.hoisted(() => ({ userId: "router-guards-user" }));

// Real rate limiters (dependency-free module), stubbed session only.
vi.mock("../../../middleware", async () => {
  const rateLimit = await import("../../../rate-limit");
  return {
    enforceAuth: createMiddleware(async (c, next) => {
      c.set("user", { id: auth.userId });
      await next();
    }),
    enforceUserRateLimit: rateLimit.enforceUserRateLimit,
    enforceGuestIpRateLimit: rateLimit.enforceGuestIpRateLimit,
    validate: (
      target: "json" | "query",
      schema: Parameters<typeof zValidator>[1],
    ) => zValidator(target, schema),
  };
});

vi.mock("@workspace/billing/server", () => ({
  getCustomersWithPurchasesByReferenceId: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
}));

const createTestApp = () =>
  new Hono()
    .onError((err, c) => {
      const status = getStatusCode(err) as 500;
      if (err instanceof HttpException) {
        return c.json({ code: err.code, message: err.message }, status);
      }
      return c.json({ message: err.message }, status);
    })
    .route("/", nextjobRouter);

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const tailoringPayload = {
  jobId: "job-remotive-101",
  language: "en",
  includeCoverLetter: false,
};

let userCounter = 0;
const useFreshUser = (label: string): string => {
  userCounter += 1;
  auth.userId = `router-guards-${label}-${userCounter}`;
  return auth.userId;
};

describe("nextjob router guards (M0.1)", () => {
  beforeEach(() => {
    resetStoreForTesting();
    delete process.env.OPENAI_API_KEY;
  });

  it("refuses /tailoring/generate without data-processing consent", async () => {
    const userId = useFreshUser("consent");
    await updateCandidateConsent(userId, { dataProcessingConsent: false });

    const res = await createTestApp().request(
      "/tailoring/generate",
      post(tailoringPayload),
    );

    expect(res.status).toBe(HttpStatusCode.FORBIDDEN);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.consentRequired",
    );
  });

  it("rate limits /tailoring/generate on the shared AI budget", async () => {
    const userId = useFreshUser("tailoring-limit");
    await updateCandidateConsent(userId, {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    const app = createTestApp();

    for (let i = 0; i < 20; i++) {
      const res = await app.request(
        "/tailoring/generate",
        post(tailoringPayload),
      );
      expect(res.status).toBe(200);
    }

    const blocked = await app.request(
      "/tailoring/generate",
      post(tailoringPayload),
    );
    expect(blocked.status).toBe(HttpStatusCode.TOO_MANY_REQUESTS);
  });

  it("throttles sync and hydrate in their own bucket", async () => {
    await updateCandidateConsent(useFreshUser("sync-limit"), {
      dataProcessingConsent: true,
    });
    const app = createTestApp();

    for (let i = 0; i < 5; i++) {
      expect((await app.request("/career/sync-db", post({}))).status).toBe(200);
      expect((await app.request("/career/hydrate-db", post({}))).status).toBe(
        200,
      );
    }
    expect((await app.request("/career/sync-db", post({}))).status).toBe(
      HttpStatusCode.TOO_MANY_REQUESTS,
    );
    expect((await app.request("/jobs/sync", post({}))).status).toBe(
      HttpStatusCode.TOO_MANY_REQUESTS,
    );
  });

  it("keeps sync working after the AI budget is spent", async () => {
    const userId = useFreshUser("buckets-apart");
    await updateCandidateConsent(userId, {
      dataProcessingConsent: true,
      aiAnalysisConsent: true,
    });
    const app = createTestApp();

    // Spend the whole AI budget (20 per window). With a single shared bucket
    // the sync call below would be refused too.
    for (let i = 0; i < 20; i++) {
      expect(
        (await app.request("/tailoring/generate", post(tailoringPayload)))
          .status,
      ).toBe(200);
    }
    expect(
      (await app.request("/tailoring/generate", post(tailoringPayload))).status,
    ).toBe(HttpStatusCode.TOO_MANY_REQUESTS);

    expect((await app.request("/career/sync-db", post({}))).status).toBe(200);
  });

  it("rejects career import content over the cap", async () => {
    await updateCandidateConsent(useFreshUser("import-cap"), {
      dataProcessingConsent: true,
    });

    const res = await createTestApp().request(
      "/career/import",
      post({
        format: "text",
        content: "x".repeat(MAX_CAREER_IMPORT_CHARS + 1),
      }),
    );

    expect(res.status).toBe(400);
  });
});

/** Streaming request bodies need duplex: "half", which TypeScript's DOM types omit. */
interface StreamingRequestInit extends RequestInit {
  duplex: "half";
}

const createLimitedApp = (maxSize?: number) =>
  new Hono()
    .onError((err, c) => {
      const status = getStatusCode(err) as 413;
      return c.json(
        { code: err instanceof HttpException ? err.code : undefined },
        status,
      );
    })
    .use(enforceApiBodyLimit(maxSize))
    .post("/echo", async (c) => c.json({ size: (await c.req.text()).length }));

describe("global API body limit (M0.1)", () => {
  it("defaults to 1 MiB", () => {
    expect(MAX_API_BODY_BYTES).toBe(1024 * 1024);
  });

  it("returns 413 error.payloadTooLarge for a streamed body over the limit", async () => {
    const res = await createLimitedApp(1024).request("/echo", {
      method: "POST",
      body: "x".repeat(2048),
    });

    expect(res.status).toBe(HttpStatusCode.PAYLOAD_TOO_LARGE);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.payloadTooLarge",
    );
  });

  it("rejects by Content-Length before reading the body, as real clients send it", async () => {
    const res = await createLimitedApp(1024).request("/echo", {
      method: "POST",
      headers: { "Content-Length": "2048" },
      body: "x".repeat(2048),
    });

    expect(res.status).toBe(HttpStatusCode.PAYLOAD_TOO_LARGE);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.payloadTooLarge",
    );
  });

  it("passes a body under the limit through unchanged", async () => {
    const res = await createLimitedApp(1024).request("/echo", {
      method: "POST",
      body: "x".repeat(512),
    });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { size: number }).size).toBe(512);
  });

  it.each(["10", "1junk", " 10", "-1"])(
    "counts the real bytes when Content-Length says %j",
    async (declared) => {
      const init: StreamingRequestInit = {
        method: "POST",
        headers: { "Content-Length": declared },
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("x".repeat(2048)));
            controller.close();
          },
        }),
        duplex: "half",
      };
      const res = await createLimitedApp(1024).request("/echo", init);

      expect(res.status).toBe(HttpStatusCode.PAYLOAD_TOO_LARGE);
    },
  );

  it("serves a DELETE with an empty body stream from a foreign Request object", async () => {
    // Next.js hands route handlers its own request object, which the
    // platform Request constructor cannot copy ("Failed to parse URL from
    // [object Request]"), and sends DELETE with an empty body stream and no
    // Content-Length. A proxy reproduces both.
    const deleteInit: StreamingRequestInit = {
      method: "DELETE",
      body: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
      duplex: "half",
    };
    const native = new Request("http://localhost/items/1", deleteInit);
    const foreign = new Proxy(native, {
      get(target, property) {
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    // The message differs between runtimes; both throw a TypeError.
    expect(() => new Request(foreign)).toThrow(TypeError);

    const app = createLimitedApp(1024).delete("/items/:id", (c) =>
      c.json({ deleted: c.req.param("id") }),
    );
    const res = await app.fetch(foreign);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: "1" });
  });

  it("keeps a chunked body readable by parsers and by the raw request", async () => {
    const app = createLimitedApp(1024).post("/both", async (c) => {
      // A signature check reads a copy of the raw body; the route then
      // parses the same body.
      const raw = await c.req.raw.clone().text();
      const parsed: unknown = await c.req.json();
      return c.json({ parsed, raw });
    });
    const chunkedInit: StreamingRequestInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"a":'));
          controller.enqueue(new TextEncoder().encode("1}"));
          controller.close();
        },
      }),
      duplex: "half",
    };
    const res = await app.request("/both", chunkedInit);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ parsed: { a: 1 }, raw: '{"a":1}' });
  });
});
