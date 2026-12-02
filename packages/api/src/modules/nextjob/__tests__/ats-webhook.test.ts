import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as z from "zod";

import { saveApplicationReply } from "../application-replies";
import { createOrPrepareApplication } from "../applications-service";
import { updateCandidateConsent } from "../privacy-service";
import { getUserStore, resetStoreForTesting } from "../store";
import { atsWebhookRouter } from "../webhook-router";
import {
  computeHmacSha256,
  createAtsWebhookSignature,
  normalizeSignature,
  processAtsWebhookEvent,
  resetWebhookDedupForTesting,
  timingSafeCompare,
  verifyAtsWebhookSignature,
  verifyGreenhouseSignature,
  verifyHmacSha256,
  verifyLeverSignature,
} from "../webhook-service";

describe("Inbound Enterprise ATS Webhook Verification (Issue #311)", () => {
  const greenhouseSecret = "gh_sec_test_secret_key_998877";
  const leverSecret = "lever_sec_test_token_445566";
  // Lever puts a random 48-character token in every delivery.
  const leverToken = "lever-token-".padEnd(48, "x");

  const webhookSuccessSchema = z.object({
    success: z.boolean(),
    provider: z.string(),
    eventType: z.string(),
    handled: z.boolean().optional(),
  });

  const webhookErrorSchema = z.object({
    error: z.string(),
    message: z.string().optional(),
  });

  beforeEach(() => {
    process.env.GREENHOUSE_WEBHOOK_SECRET = greenhouseSecret;
    process.env.LEVER_WEBHOOK_SECRET = leverSecret;
    resetWebhookDedupForTesting();
  });

  afterEach(() => {
    delete process.env.GREENHOUSE_WEBHOOK_SECRET;
    delete process.env.LEVER_WEBHOOK_SECRET;
  });

  // --------------------------------------------------------------------------
  // Core HMAC-SHA256 Utility Tests
  // --------------------------------------------------------------------------
  describe("HMAC-SHA256 Core Verification & Timing Safety", () => {
    it("compares strings in constant time and rejects mismatching lengths or characters", () => {
      expect(timingSafeCompare("abcdef123456", "abcdef123456")).toBe(true);
      expect(timingSafeCompare("abcdef123456", "abcdef123457")).toBe(false);
      expect(timingSafeCompare("abcdef123456", "abcdef12345")).toBe(false);
      expect(timingSafeCompare("", "")).toBe(true);
    });

    it("normalizes algorithm prefixes and whitespace", () => {
      expect(
        normalizeSignature(
          "sha256 37d2725109df92747ffcee59833a1d1262d74b9703fa1234c789407218b4a4ef",
        ),
      ).toBe(
        "37d2725109df92747ffcee59833a1d1262d74b9703fa1234c789407218b4a4ef",
      );
      expect(
        normalizeSignature(
          "sha256=37d2725109df92747ffcee59833a1d1262d74b9703fa1234c789407218b4a4ef ",
        ),
      ).toBe(
        "37d2725109df92747ffcee59833a1d1262d74b9703fa1234c789407218b4a4ef",
      );
    });

    it("verifies valid HMAC-SHA256 hex signatures and rejects tampered digests", () => {
      const payload = JSON.stringify({ action: "ping", timestamp: 123456 });
      const validHex = computeHmacSha256(payload, greenhouseSecret, "hex");

      expect(verifyHmacSha256(payload, validHex, greenhouseSecret)).toBe(true);

      // Tampered signature character
      const tamperedHex =
        validHex.slice(0, -1) + (validHex.endsWith("0") ? "1" : "0");
      expect(verifyHmacSha256(payload, tamperedHex, greenhouseSecret)).toBe(
        false,
      );

      // Tampered payload
      const tamperedPayload = JSON.stringify({
        action: "ping",
        timestamp: 123457,
      });
      expect(
        verifyHmacSha256(tamperedPayload, validHex, greenhouseSecret),
      ).toBe(false);

      // Wrong secret
      expect(verifyHmacSha256(payload, validHex, "wrong_secret_123")).toBe(
        false,
      );
    });
  });

  // --------------------------------------------------------------------------
  // Greenhouse ATS Webhook Verification
  // --------------------------------------------------------------------------
  describe("Greenhouse Webhook Verification", () => {
    const greenhousePayload = JSON.stringify({
      action: "candidate_stage_change",
      payload: {
        candidate: {
          id: 98765,
          first_name: "Alex",
          last_name: "Candidate",
        },
        application: {
          id: 54321,
          status: "active",
          current_stage: { name: "Technical Interview" },
        },
      },
    });

    it("verifies valid Greenhouse signatures with `sha256 <hex>` format", () => {
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        greenhousePayload,
        greenhouseSecret,
      );

      const isValid = verifyGreenhouseSignature(
        greenhousePayload,
        headerValue,
        greenhouseSecret,
      );
      expect(isValid).toBe(true);
    });

    it("verifies valid Greenhouse signatures with plain hex and `sha256=` format", () => {
      const rawHex = computeHmacSha256(
        greenhousePayload,
        greenhouseSecret,
        "hex",
      );

      expect(
        verifyGreenhouseSignature(greenhousePayload, rawHex, greenhouseSecret),
      ).toBe(true);
      expect(
        verifyGreenhouseSignature(
          greenhousePayload,
          `sha256=${rawHex}`,
          greenhouseSecret,
        ),
      ).toBe(true);
    });

    it("rejects tampered Greenhouse signatures", () => {
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        greenhousePayload,
        greenhouseSecret,
      );
      const tamperedHeader = `${headerValue.slice(0, -2)}ff`;

      expect(
        verifyGreenhouseSignature(
          greenhousePayload,
          tamperedHeader,
          greenhouseSecret,
        ),
      ).toBe(false);
    });

    it("rejects Greenhouse webhooks when payload has been modified", () => {
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        greenhousePayload,
        greenhouseSecret,
      );
      const modifiedPayload = greenhousePayload.replace(
        "Technical Interview",
        "Offer",
      );

      expect(
        verifyGreenhouseSignature(
          modifiedPayload,
          headerValue,
          greenhouseSecret,
        ),
      ).toBe(false);
    });

    it("rejects Greenhouse webhooks with missing signature or empty secret", () => {
      expect(
        verifyGreenhouseSignature(greenhousePayload, null, greenhouseSecret),
      ).toBe(false);
      expect(
        verifyGreenhouseSignature(
          greenhousePayload,
          undefined,
          greenhouseSecret,
        ),
      ).toBe(false);
      expect(verifyGreenhouseSignature(greenhousePayload, "any-sig", "")).toBe(
        false,
      );
    });
  });

  // --------------------------------------------------------------------------
  // Lever ATS Webhook Verification
  // --------------------------------------------------------------------------
  describe("Lever Webhook Verification", () => {
    it("verifies Lever's documented scheme: HMAC-SHA256 of payload token + triggeredAt, keyed with the signature token", () => {
      // Computed here, not with the helper, so the vendor's scheme is pinned
      // independently of our signing code. Source: Lever API docs, Webhooks >
      // Securing webhooks > Request signing.
      const triggeredAt = Date.now();
      const signature = computeHmacSha256(
        `${leverToken}${triggeredAt}`,
        leverSecret,
        "hex",
      );
      const body: Record<string, unknown> = {
        id: "evt-doc-1",
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(body), {
          parsedBody: body,
          secret: leverSecret,
        }),
      ).toBe(true);
    });

    it("rejects the old scheme that signed the configured secret instead of the payload token", () => {
      const triggeredAt = Date.now();
      const body: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature: computeHmacSha256(
          `${leverSecret}${triggeredAt}`,
          leverSecret,
          "hex",
        ),
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(body), {
          parsedBody: body,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("rejects a body-embedded signature when the payload carries no token", () => {
      const triggeredAt = Date.now();
      const body: Record<string, unknown> = {
        event: "candidateStageChange",
        triggeredAt,
        signature: computeHmacSha256(`${triggeredAt}`, leverSecret, "hex"),
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(body), {
          parsedBody: body,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("verifies valid Lever body-embedded signatures (token + triggeredAt)", () => {
      const triggeredAt = Date.now();
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const leverBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: {
          candidateId: "cand-001",
          toStage: "Offer Extended",
        },
      };

      const rawBody = JSON.stringify(leverBody);
      const isValid = verifyLeverSignature(rawBody, {
        parsedBody: leverBody,
        secret: leverSecret,
      });

      expect(isValid).toBe(true);
    });

    it("rejects tampered Lever signatures in body", () => {
      const triggeredAt = Date.now();
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const tamperedBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature: signature.slice(0, -2) + "aa",
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(tamperedBody), {
          parsedBody: tamperedBody,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("rejects Lever webhooks if triggeredAt timestamp is altered", () => {
      const triggeredAt = Date.now();
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const alteredTimestampBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt: triggeredAt + 5000,
        signature,
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(alteredTimestampBody), {
          parsedBody: alteredTimestampBody,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("rejects stale Lever timestamps inside the replay window policy (signed but old)", () => {
      // Correctly signed body from March 2024: signature matches, but the
      // timestamp is far outside MAX_WEBHOOK_AGE_SECONDS.
      const triggeredAt = 1710000000000;
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const staleBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(staleBody), {
          parsedBody: staleBody,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("rejects far-future Lever timestamps (both-direction window)", () => {
      const triggeredAt = Date.now() + 60 * 60 * 1000; // 1 hour ahead
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const futureBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(futureBody), {
          parsedBody: futureBody,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("accepts fresh epoch-seconds triggeredAt via ms/s normalization", () => {
      const triggeredAt = Math.floor(Date.now() / 1000); // epoch seconds
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const secondsBody: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(secondsBody), {
          parsedBody: secondsBody,
          secret: leverSecret,
        }),
      ).toBe(true);
    });

    it("rejects non-finite triggeredAt values", () => {
      const body: Record<string, unknown> = {
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt: "not-a-timestamp",
        signature: "irrelevant",
        data: { candidateId: "cand-001" },
      };

      expect(
        verifyLeverSignature(JSON.stringify(body), {
          parsedBody: body,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("rejects replayed stale deliveries even when the raw-body header signature is valid", () => {
      // Replay defense: a captured header-mode delivery whose body carries an
      // old `triggeredAt` must be rejected by the freshness pre-check even
      // though its raw-body HMAC header still validates (regression test for
      // the header-fallback replay bypass).
      const triggeredAt = 1710000000000; // March 2024: stale
      const rawBody = JSON.stringify({
        event: "candidateStageChange",
        triggeredAt,
        data: { candidateId: "cand-001" },
      });
      const headerValue = computeHmacSha256(rawBody, leverSecret, "hex");

      expect(
        verifyLeverSignature(rawBody, {
          signatureHeader: headerValue,
          parsedBody: JSON.parse(rawBody) as Record<string, unknown>,
          secret: leverSecret,
        }),
      ).toBe(false);
    });

    it("verifies Lever requests signed via header fallback", () => {
      const rawBody = JSON.stringify({ event: "ping", id: "evt_123" });
      const rawHex = computeHmacSha256(rawBody, leverSecret, "hex");

      const isValid = verifyLeverSignature(rawBody, {
        signatureHeader: rawHex,
        secret: leverSecret,
      });
      expect(isValid).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // Unified verifyAtsWebhookSignature & Event Processing
  // --------------------------------------------------------------------------
  describe("Unified ATS Webhook Verifier", () => {
    it("handles Greenhouse and Lever with appropriate configuration", () => {
      const ghPayload = JSON.stringify({ action: "ping" });
      const { headerValue: ghHeader } = createAtsWebhookSignature(
        "greenhouse",
        ghPayload,
        greenhouseSecret,
      );

      const ghResult = verifyAtsWebhookSignature({
        provider: "greenhouse",
        rawBody: ghPayload,
        signatureHeader: ghHeader,
        secret: greenhouseSecret,
      });
      expect(ghResult.valid).toBe(true);

      const triggeredAt = Date.now();
      const { signature: leverSig } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );
      const leverBody = {
        event: "ping",
        token: leverToken,
        triggeredAt,
        signature: leverSig,
      };

      const leverResult = verifyAtsWebhookSignature({
        provider: "lever",
        rawBody: JSON.stringify(leverBody),
        parsedBody: leverBody,
        secret: leverSecret,
      });
      expect(leverResult.valid).toBe(true);
    });

    it("returns descriptive error on missing secret", () => {
      const result = verifyAtsWebhookSignature({
        provider: "greenhouse",
        rawBody: "{}",
        secret: "",
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Missing webhook secret");
    });

    it("processes webhook event metadata accurately", () => {
      const ghResult = processAtsWebhookEvent("greenhouse", {
        action: "candidate_hired",
        payload: { candidate: { id: 1 } },
      });
      expect(ghResult.success).toBe(true);
      expect(ghResult.eventType).toBe("candidate_hired");
      // No application can be resolved from an unrelated payload: ack only.
      expect(ghResult.handled).toBe(false);
      expect(ghResult.details?.resolution).toBe("unmatched");

      const leverResult = processAtsWebhookEvent("lever", {
        event: "candidateHired",
        data: { candidateId: "c_1" },
      });
      expect(leverResult.success).toBe(true);
      expect(leverResult.eventType).toBe("candidateHired");
      expect(leverResult.handled).toBe(false);
    });
  });

  // --------------------------------------------------------------------------
  // Endpoint & Router Tests
  // --------------------------------------------------------------------------
  describe("ATS Webhook Router Endpoints", () => {
    it("POST /greenhouse returns 200 on valid signature", async () => {
      const payload = JSON.stringify({
        action: "candidate_stage_change",
        payload: { candidate: { id: 123 } },
      });
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        payload,
        greenhouseSecret,
      );

      const res = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Signature: headerValue,
        },
        body: payload,
      });

      expect(res.status).toBe(200);
      const body = webhookSuccessSchema.parse(await res.json());
      expect(body.success).toBe(true);
      expect(body.provider).toBe("greenhouse");
      expect(body.eventType).toBe("candidate_stage_change");
      // No resolvable application for this unrelated payload: acknowledged only.
      expect(body.handled).toBe(false);
    });

    it("POST /greenhouse returns 401 Unauthorized on tampered signature", async () => {
      const payload = JSON.stringify({ action: "ping" });
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        payload,
        greenhouseSecret,
      );
      const tamperedHeader = `${headerValue.slice(0, -2)}00`;

      const res = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Signature: tamperedHeader,
        },
        body: payload,
      });

      expect(res.status).toBe(401);
      const body = webhookErrorSchema.parse(await res.json());
      expect(body.error).toBe("Unauthorized");
      expect(body.message).toContain("signature");
    });

    it("POST /greenhouse returns 401 Unauthorized on missing signature", async () => {
      const payload = JSON.stringify({ action: "ping" });

      const res = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: payload,
      });

      expect(res.status).toBe(401);
      const body = webhookErrorSchema.parse(await res.json());
      expect(body.error).toBe("Unauthorized");
    });

    it("POST /lever returns 200 on valid body-embedded signature", async () => {
      const triggeredAt = Date.now();
      const { signature } = createAtsWebhookSignature(
        "lever",
        { token: leverToken },
        leverSecret,
        { triggeredAt },
      );

      const leverPayload = JSON.stringify({
        event: "candidateStageChange",
        token: leverToken,
        triggeredAt,
        signature,
        data: { candidateId: "cand_lever_99" },
      });

      const res = await atsWebhookRouter.request("/lever", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: leverPayload,
      });

      expect(res.status).toBe(200);
      const body = webhookSuccessSchema.parse(await res.json());
      expect(body.success).toBe(true);
      expect(body.provider).toBe("lever");
      expect(body.eventType).toBe("candidateStageChange");
    });

    it("POST /lever returns 401 Unauthorized on tampered signature", async () => {
      const triggeredAt = 1715000000000;
      const leverPayload = JSON.stringify({
        event: "candidateStageChange",
        triggeredAt,
        signature: "invalid_hex_digest_1234567890abcdef",
        data: { candidateId: "cand_lever_99" },
      });

      const res = await atsWebhookRouter.request("/lever", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: leverPayload,
      });

      expect(res.status).toBe(401);
      const body = webhookErrorSchema.parse(await res.json());
      expect(body.error).toBe("Unauthorized");
    });

    it("POST /:provider returns 400 Bad Request on unsupported ATS provider", async () => {
      const res = await atsWebhookRouter.request("/workday_custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ping" }),
      });

      expect(res.status).toBe(400);
      const body = webhookErrorSchema.parse(await res.json());
      expect(body.error).toBe("Bad Request");
      expect(body.message).toContain("Unsupported ATS provider");
    });

    it("returns 400 Bad Request on empty or malformed JSON payload", async () => {
      const resEmpty = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "",
      });
      expect(resEmpty.status).toBe(400);

      const resMalformed = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{ action: broken-json }",
      });
      expect(resMalformed.status).toBe(400);
    });

    it("routes webhooks through parent router without requiring user session authentication", async () => {
      const parentRouter = new Hono()
        .route("/webhooks", atsWebhookRouter)
        .use(async (c, next) => {
          const auth = c.req.header("authorization");
          if (!auth) {
            return c.json({ error: "Unauthorized" }, 401);
          }
          await next();
        })
        .get("/today", (c) => c.json({ ok: true }));

      const payload = JSON.stringify({ action: "ping" });
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        payload,
        greenhouseSecret,
      );

      // Webhook route inside parentRouter (/webhooks/greenhouse) must succeed without session auth
      const webhookRes = await parentRouter.request("/webhooks/greenhouse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Signature: headerValue,
        },
        body: payload,
      });

      expect(webhookRes.status).toBe(200);

      // Authenticated route (/today) still strictly requires auth
      const protectedRes = await parentRouter.request("/today", {
        method: "GET",
      });
      expect(protectedRes.status).toBe(401);
    });
  });

  // --------------------------------------------------------------------------
  // Webhook → Application State Mapping
  // --------------------------------------------------------------------------
  describe("Webhook to Application State Mapping", () => {
    const webhookUserId = "user-webhook-001";
    const webhookJobId = "job-remotive-101";

    const seedApplication = () => {
      resetStoreForTesting();
      const { application } = createOrPrepareApplication(webhookUserId, {
        jobId: webhookJobId,
        language: "en",
      });
      saveApplicationReply(webhookUserId, {
        action: "associate",
        applicationId: application.id,
        association: { provider: "greenhouse", externalId: "54321" },
      });
      return application;
    };

    it("transitions a matched application to Interview on an interview-type webhook", () => {
      const application = seedApplication();

      const result = processAtsWebhookEvent("greenhouse", {
        action: "candidate_interview_scheduled",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      });

      expect(result.success).toBe(true);
      expect(result.handled).toBe(true);
      expect(result.details?.applicationId).toBe(application.id);
      expect(result.details?.mappedToUiStatus).toBe("Interview");

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      expect(updated?.uiStatus).toBe("Interview");
      expect(updated?.internalState).toBe("INTERVIEW");
      expect(updated?.events[0]?.reason).toContain(
        "ATS webhook event (greenhouse)",
      );
    });

    it("leaves one unique company/title match unresolved even when a different provider is associated", () => {
      const application = seedApplication();
      const before = structuredClone(application);
      const result = processAtsWebhookEvent(
        "lever",
        {
          event: "candidateRejected",
          data: {
            company: application.company,
            position: application.roleTitle,
          },
        },
        true,
      );
      expect(result.handled).toBe(false);
      expect(application).toEqual(before);
    });

    it("does not resolve applications from title-only or company-only hints", () => {
      const application = seedApplication();

      // Title-only hint: even a unique title must not resolve without a
      // matching company hint.
      const titleOnly = processAtsWebhookEvent("greenhouse", {
        action: "candidate_rejected",
        payload: { job: { title: "Senior Full-Stack Engineer" } },
      });
      expect(titleOnly.success).toBe(true);
      expect(titleOnly.handled).toBe(false);

      // Company-only hint: same conservative requirement.
      const companyOnly = processAtsWebhookEvent("lever", {
        event: "candidateRejected",
        data: { company: "Acme Cloud Systems" },
      });
      expect(companyOnly.handled).toBe(false);

      const store = getUserStore(webhookUserId);
      const untouched = store.applications.find((a) => a.id === application.id);
      expect(untouched?.uiStatus).toBe("Needs Approval");
    });

    it("appends an ASSESSMENT event only for assessment webhooks without changing status", () => {
      const application = seedApplication();

      const result = processAtsWebhookEvent("greenhouse", {
        action: "assessment_completed",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      });

      expect(result.success).toBe(true);
      expect(result.handled).toBe(true);
      expect(result.details?.eventOnly).toBe(true);
      expect(result.details?.toState).toBe("ASSESSMENT");

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      expect(updated?.uiStatus).toBe("Needs Approval");
      expect(updated?.internalState).toBe("READY_FOR_REVIEW");
      expect(updated?.events[0]?.toState).toBe("ASSESSMENT");
      expect(updated?.events[0]?.actor).toBe("ats_webhook");
    });

    it("appends an event only for unknown webhook events without changing status", () => {
      const application = seedApplication();

      const result = processAtsWebhookEvent("greenhouse", {
        action: "note_added",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      });

      expect(result.success).toBe(true);
      expect(result.handled).toBe(true);
      expect(result.details?.eventOnly).toBe(true);

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      expect(updated?.uiStatus).toBe("Needs Approval");
      expect(updated?.internalState).toBe("READY_FOR_REVIEW");
      expect(updated?.events[0]?.reason).toContain("note_added");
    });

    it("never marks an application as Confirmed via webhook", () => {
      const application = seedApplication();

      const result = processAtsWebhookEvent("greenhouse", {
        action: "application_confirmed",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      });

      expect(result.success).toBe(true);
      expect(result.handled).toBe(true);

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      expect(updated?.uiStatus).not.toBe("Confirmed");
      expect(updated?.internalState).toBe("READY_FOR_REVIEW");
    });

    it("suppresses an identical retried delivery instead of re-firing the transition", () => {
      const application = seedApplication();
      const payload = {
        action: "interview_scheduled",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      };

      const first = processAtsWebhookEvent("greenhouse", payload);
      expect(first.handled).toBe(true);

      // Provider retry / in-window replay: same event identity must not
      // re-run the transition or append a duplicate event.
      const second = processAtsWebhookEvent("greenhouse", payload);
      expect(second.success).toBe(true);
      expect(second.handled).toBe(false);
      expect(second.details?.resolution).toBe("duplicate_suppressed");

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      const transitionEvents = updated?.events.filter(
        (e) => e.toState === "INTERVIEW",
      );
      expect(transitionEvents).toHaveLength(1);
    });

    it("acknowledges unmatched payloads with handled:false without mutating any application", () => {
      const application = seedApplication();

      const noHints = processAtsWebhookEvent("greenhouse", {
        action: "candidate_stage_change",
        payload: { candidate: { id: 1 } },
      });
      expect(noHints.handled).toBe(false);

      // Ambiguous: two applications share the same role title, so a title-only
      // hint cannot be resolved conservatively.
      createOrPrepareApplication(webhookUserId, {
        jobId: "job-greenhouse-102",
        language: "en",
      });
      const ambiguous = processAtsWebhookEvent("greenhouse", {
        action: "candidate_rejected",
        payload: { job: { title: "Senior Full-Stack Engineer" } },
      });
      expect(ambiguous.handled).toBe(false);

      const unknownId = processAtsWebhookEvent("greenhouse", {
        action: "candidate_rejected",
        applicationId: "app-does-not-exist",
      });
      expect(unknownId.handled).toBe(false);

      const store = getUserStore(webhookUserId);
      const untouched = store.applications.find((a) => a.id === application.id);
      expect(untouched?.uiStatus).toBe("Needs Approval");
    });

    it("end-to-end: signed router webhook transitions the matched application", async () => {
      const application = seedApplication();
      await updateCandidateConsent(webhookUserId, {
        dataProcessingConsent: true,
      });

      const payload = JSON.stringify({
        action: "interview_scheduled",
        applicationId: application.id,
        payload: { application: { id: 54321 } },
      });
      const { headerValue } = createAtsWebhookSignature(
        "greenhouse",
        payload,
        greenhouseSecret,
      );

      const res = await atsWebhookRouter.request("/greenhouse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Signature: headerValue,
        },
        body: payload,
      });

      expect(res.status).toBe(200);
      const body = webhookSuccessSchema.parse(await res.json());
      expect(body.handled).toBe(true);

      const store = getUserStore(webhookUserId);
      const updated = store.applications.find((a) => a.id === application.id);
      expect(updated?.uiStatus).toBe("Interview");
    });
  });
});
