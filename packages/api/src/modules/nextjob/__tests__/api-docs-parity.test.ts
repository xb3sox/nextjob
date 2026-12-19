import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";

import { updateCandidateConsent } from "../privacy-service";
import { nextjobRouter } from "../router";
import { resetStoreForTesting } from "../store";

/**
 * Parity between the published API reference (docs/api) and the routes the
 * NextJob router actually mounts (#573). OpenAPI operations marked
 * `x-nextjob-status: observed` must be mounted; every other operation must be
 * marked `proposal`. Domains listed in RECONCILED_PREFIXES must document
 * every mounted route under them.
 */

const auth = vi.hoisted(() => ({ userId: "api-docs-parity-user" }));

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

const DOCS = new URL("../../../../../../docs/api/", import.meta.url);
const NEXTJOB_SERVER = "/api/nextjob";
const HTTP_METHODS = ["get", "put", "post", "delete", "patch"] as const;

/** Domains whose docs have been reconciled with the router. */
const RECONCILED_PREFIXES = ["/applications"] as const;

/** Markdown pages for reconciled domains. */
const RECONCILED_PAGES = ["applications.md", "approvals.md"] as const;

interface OpenApiOperation {
  "x-nextjob-status"?: "observed" | "proposal";
}

interface OpenApiDocument {
  servers: { url: string }[];
  paths: Record<string, Record<string, unknown>>;
}

interface DocumentedOperation {
  method: string;
  path: string;
  status: OpenApiOperation["x-nextjob-status"];
}

const readDoc = (name: string): string =>
  readFileSync(new URL(name, DOCS), "utf8");

const openapi = JSON.parse(readDoc("openapi.json")) as OpenApiDocument;

const documentedOperations = (): DocumentedOperation[] =>
  Object.entries(openapi.paths).flatMap(([path, item]) =>
    HTTP_METHODS.filter((method) => method in item).map((method) => ({
      method: method.toUpperCase(),
      // OpenAPI `{id}` → Hono `:id`.
      path: path.replace(/\{([^}]+)\}/g, ":$1"),
      status: (item[method] as OpenApiOperation)["x-nextjob-status"],
    })),
  );

const mountedRoutes = (): Set<string> =>
  new Set(
    nextjobRouter.routes
      .filter((route) => route.method !== "ALL")
      .map((route) => `${route.method} ${route.path}`),
  );

const isReconciled = (path: string): boolean =>
  RECONCILED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );

const createTestApp = () => new Hono().route("/", nextjobRouter);

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Object keys at every depth, so a fixture cannot drift from the response. */
const shape = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.length ? [shape(value[0])] : [];
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape((value as Record<string, unknown>)[key])]),
    );
  }
  return value === null ? null : typeof value;
};

const FIXTURES = [
  "submission-uncertain.json",
  "submission-employer-evidence.json",
] as const;

const fixture = (name: string): Record<string, unknown> =>
  JSON.parse(readDoc(`fixtures/${name}`)) as Record<string, unknown>;

const submissionStatesSchema = z.object({
  uiStatus: z.string(),
  internalState: z.string(),
  receipt: z.object({ verificationStatus: z.string() }),
});

/** The documented status fields of an application response. */
const statesOf = (value: unknown) => {
  const { uiStatus, internalState, receipt } =
    submissionStatesSchema.parse(value);
  return {
    uiStatus,
    internalState,
    verificationStatus: receipt.verificationStatus,
  };
};

/** Prepare, approve and submit through the router; returns the response. */
const submit = async (body: Record<string, unknown>) => {
  const app = createTestApp();
  const prepared = await app.request(
    "/applications/prepare",
    post({ jobId: "job-remotive-101", language: "en" }),
  );
  expect(prepared.status).toBe(200);
  const { application } = (await prepared.json()) as {
    application: { id: string };
  };
  const approved = await app.request(
    "/applications/approve",
    post({ applicationId: application.id }),
  );
  expect(approved.status).toBe(200);
  const submitted = await app.request(
    "/applications/submit",
    post({ applicationId: application.id, ...body }),
  );
  expect(submitted.status).toBe(200);
  return { app, id: application.id, body: await submitted.json() };
};

describe("API reference parity with the mounted NextJob router", () => {
  it("documents the NextJob mount point as the server", () => {
    expect(openapi.servers.map((server) => server.url)).toContain(
      NEXTJOB_SERVER,
    );
  });

  it("marks every documented operation as observed or proposal", () => {
    const unmarked = documentedOperations().filter(
      (op) => op.status !== "observed" && op.status !== "proposal",
    );
    expect(unmarked).toEqual([]);
  });

  it("mounts every operation documented as observed", () => {
    const mounted = mountedRoutes();
    const missing = documentedOperations()
      .filter((op) => op.status === "observed")
      .map((op) => `${op.method} ${op.path}`)
      .filter((route) => !mounted.has(route));
    expect(missing).toEqual([]);
  });

  it("documents every mounted route of a reconciled domain as observed", () => {
    const observed = new Set(
      documentedOperations()
        .filter((op) => op.status === "observed")
        .map((op) => `${op.method} ${op.path}`),
    );
    const undocumented = [...mountedRoutes()]
      .filter((route) => isReconciled(route.split(" ")[1] ?? ""))
      .filter((route) => !observed.has(route));
    expect(undocumented).toEqual([]);
  });

  it("only lists mounted routes in reconciled domain pages", () => {
    const mounted = mountedRoutes();
    const listed = RECONCILED_PAGES.flatMap((page) =>
      [
        ...readDoc(page).matchAll(
          /^\|\s*`(GET|POST|PUT|PATCH|DELETE)`\s*\|\s*`([^`]+)`/gm,
        ),
      ].map(([, method, path]) => `${method} ${path}`),
    );
    expect(listed.filter((route) => !mounted.has(route))).toEqual([]);
    const unlisted = [...mounted]
      .filter((route) => isReconciled(route.split(" ")[1] ?? ""))
      .filter((route) => !listed.includes(route));
    expect(unlisted).toEqual([]);
  });

  it("keeps submission fixtures free of candidate identifiers", () => {
    for (const name of FIXTURES) {
      expect(readDoc(`fixtures/${name}`)).not.toMatch(/@|api-docs-parity-user/);
      expect(fixture(name)).toMatchObject({
        userId: "user-example",
        approvedByUserId: "user-example",
      });
    }
  });

  describe("submission fixtures", () => {
    beforeEach(async () => {
      resetStoreForTesting();
      // Unkeyed receipts, as in the fixtures (keyId null), whatever the
      // developer's environment holds.
      vi.stubEnv("RECEIPT_HMAC_SECRET", "");
      await updateCandidateConsent(auth.userId, {
        dataProcessingConsent: true,
      });
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("matches the uncertain submission fixture", async () => {
      const { body } = await submit({ hasConfirmationSignal: false });
      const expected = fixture("submission-uncertain.json");
      expect(shape(expected)).toEqual(shape(body));
      expect(statesOf(body)).toEqual(statesOf(expected));
      expect(statesOf(body)).toEqual({
        uiStatus: "Submission Uncertain",
        internalState: "SUBMITTED_UNVERIFIED",
        verificationStatus: "SUBMITTED_UNVERIFIED",
      });
    });

    it("matches the employer-evidence submission fixture", async () => {
      const { app, id } = await submit({ hasConfirmationSignal: false });
      const confirmed = await app.request(
        "/applications/confirm-evidence",
        post({ applicationId: id, confirmationCode: "REF-0000" }),
      );
      expect(confirmed.status).toBe(200);
      const body: unknown = await confirmed.json();
      const expected = fixture("submission-employer-evidence.json");
      expect(shape(expected)).toEqual(shape(body));
      expect(statesOf(body)).toEqual(statesOf(expected));
      expect(statesOf(body)).toEqual({
        uiStatus: "Confirmed",
        internalState: "SUBMITTED_VERIFIED",
        verificationStatus: "SUBMITTED_VERIFIED",
      });
    });
  });
});
