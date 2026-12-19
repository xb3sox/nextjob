import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getStatusCode, HttpException } from "@workspace/shared/utils";

import {
  APPLICATION_IMPORT_EXAMPLE_CSV,
  APPLICATION_IMPORT_MAX_ROWS,
  applicationImportPreviewSchema,
  applicationImportResultSchema,
  applicationItemSchema,
} from "../../../schema/nextjob";
import {
  commitApplicationImport,
  parseCsv,
  parseImportDate,
  previewApplicationImport,
  SELF_REPORTED_REASON,
  zonedDateTimeIso,
} from "../application-import-service";
import { outstandingReminder } from "../application-replies";
import {
  approveApplicationForSubmission,
  confirmSubmissionWithEvidence,
  getApplicationAnalytics,
  getTodayDashboardForUser,
  recordApplicationSubmission,
  transitionApplicationStatus,
} from "../applications-service";
import { listFollowUpsAndInterviews } from "../digest-service";
import { listJobsWithFitForUser } from "../jobs-service";
import {
  eraseCandidateData,
  exportCandidateData,
  updateCandidateConsent,
} from "../privacy-service";
import { nextjobRouter } from "../router";
import {
  createFreshUserStore,
  findVisibleJob,
  getUserStore,
  resetStoreForTesting,
  runInWorkspaceScope,
} from "../store";
import { commitWorkspaceChange } from "../workspace-context";

const auth = vi.hoisted(() => ({ userId: "import-user-a" }));
const sync = vi.hoisted(() => ({
  outcomes: [] as ("ok" | "conflict" | "down")[],
  calls: 0,
}));

vi.mock("../../../middleware", () => ({
  enforceAuth: createMiddleware(async (c, next) => {
    c.set("user", { id: auth.userId });
    await next();
  }),
  enforceUserRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  enforceGuestIpRateLimit: () =>
    createMiddleware(async (_, next) => {
      await next();
    }),
  validate: (
    target: "json" | "query",
    schema: Parameters<typeof zValidator>[1],
  ) => zValidator(target, schema),
}));

vi.mock("@workspace/billing/server", () => ({
  getCustomersWithPurchasesByReferenceId: vi.fn<() => Promise<never[]>>(
    async () => [],
  ),
}));

// PostgreSQL is the boundary: the durable write can be made to fail.
vi.mock("../db-persistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db-persistence")>();
  const store = await import("../store");
  return {
    ...actual,
    hydrateWorkspaceFromPostgres: vi.fn<(userId: string) => Promise<void>>(
      async (userId) => {
        store.getUserStore(userId).postgresHydrated = true;
      },
    ),
    requireDurableSync: vi.fn<() => Promise<void>>(async () => {
      sync.calls += 1;
      const outcome = sync.outcomes.shift() ?? "ok";
      if (outcome === "conflict") {
        throw new HttpException(409, {
          code: "error.workspaceConflict",
          message: "Your workspace changed on another device or tab.",
        });
      }
      if (outcome === "down") throw new Error("database unavailable");
    }),
  };
});

const fixture = readFileSync(
  join(__dirname, "fixtures", "application-import-gcc-global.csv"),
  "utf8",
);

const userA = "import-user-a";
const userB = "import-user-b";

const createTestApp = () =>
  new Hono()
    .onError((err, c) => {
      const status = getStatusCode(err) as 500;
      return c.json({ message: err.message }, status);
    })
    .route("/", nextjobRouter);

const post = (path: string, body: unknown) =>
  createTestApp().request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const statusByRow = (csv: string, userId = userA) =>
  Object.fromEntries(
    previewApplicationImport(userId, csv).rows.map((row) => [
      row.rowNumber,
      row.status,
    ]),
  );

const validRows = (csv: string, userId = userA) =>
  previewApplicationImport(userId, csv)
    .rows.filter((row) => row.status === "valid")
    .map((row) => row.rowNumber);

/** Runs `fn` in a scope whose store is a fresh copy, as a request would. */
const inRequestScope = <T>(fn: () => Promise<T>) =>
  runInWorkspaceScope(
    { userId: userA, store: createFreshUserStore(userA) },
    fn,
  );

const imported = (userId = userA) =>
  getUserStore(userId).applications.filter((app) => app.importProvenance);

describe("spreadsheet import of application history (#576)", () => {
  const savedDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    resetStoreForTesting();
    auth.userId = userA;
    sync.outcomes = [];
    sync.calls = 0;
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (savedDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDatabaseUrl;
  });

  describe("preview", () => {
    it("classifies the mixed GCC/global fixture without changing the workspace", () => {
      const preview = previewApplicationImport(userA, fixture);

      expect(applicationImportPreviewSchema.parse(preview)).toEqual(preview);
      expect(statusByRow(fixture)).toEqual({
        2: "valid",
        3: "duplicate", // same role at the same company, again
        4: "valid", // same company, different role
        5: "valid", // Arabic, no date
        6: "valid",
        7: "ambiguous", // 03/04/2026
        8: "invalid", // "confirmed" is not self-reportable
        9: "invalid", // no role
        10: "valid", // quoted comma, 15/01/2026 reads one way only
        11: "invalid", // unknown time zone
      });
      expect(getUserStore(userA).applications).toHaveLength(0);
    });

    it("keeps Unicode names, missing URLs and missing dates as given", () => {
      const rows = previewApplicationImport(userA, fixture).rows;
      const arabic = rows.find((row) => row.rowNumber === 5);
      expect(arabic).toMatchObject({
        role: "مهندس بيانات",
        company: "شركة الخليج للطاقة",
        stage: "Submission Uncertain",
        appliedDate: null,
        sourceUrl: null,
      });
      expect(rows.find((row) => row.rowNumber === 10)).toMatchObject({
        company: "Najd Telecom, KSA",
        appliedDate: "2026-01-15",
        stage: "Offer",
      });
    });

    it("reports each problem against its field", () => {
      const issues = Object.fromEntries(
        previewApplicationImport(userA, fixture).rows.map((row) => [
          row.rowNumber,
          row.issues,
        ]),
      );
      expect(issues[3]).toEqual([{ field: "role", code: "duplicateInFile" }]);
      expect(issues[7]).toEqual([
        { field: "appliedDate", code: "ambiguousDate" },
      ]);
      expect(issues[8]).toEqual([{ field: "stage", code: "unknownStage" }]);
      expect(issues[9]).toEqual([{ field: "role", code: "required" }]);
      expect(issues[11]).toEqual([
        { field: "timeZone", code: "invalidTimeZone" },
      ]);
    });

    it("names missing required columns and refuses oversized files", () => {
      expect(previewApplicationImport(userA, "role,company\nA,B")).toEqual({
        rows: [],
        fileIssues: [{ field: "stage", code: "missingColumn" }],
      });
      const tooMany = [
        "role,company,stage",
        ...Array.from(
          { length: APPLICATION_IMPORT_MAX_ROWS + 1 },
          (_, i) => `Role ${i},Company,saved`,
        ),
      ].join("\n");
      expect(previewApplicationImport(userA, tooMany).fileIssues).toEqual([
        { field: "file", code: "tooManyRows" },
      ]);
    });

    it("reads Arabic and Spanish headers and stages", () => {
      const csv =
        "﻿المسمى الوظيفي,الشركة,المرحلة,تاريخ التقديم\r\nمحاسب,شركة الرياض,مقابلة,٢٠٢٦-٠٢-٠١\r\n";
      expect(previewApplicationImport(userA, csv).rows[0]).toMatchObject({
        status: "valid",
        stage: "Interview",
        appliedDate: "2026-02-01",
      });
      const es = "puesto,empresa,estado\nAnalista,Empresa Uno,rechazado";
      expect(previewApplicationImport(userA, es).rows[0]).toMatchObject({
        status: "valid",
        stage: "Rejected",
      });
    });

    it("accepts the downloadable example as is", () => {
      expect(statusByRow(APPLICATION_IMPORT_EXAMPLE_CSV)).toEqual({
        2: "valid",
        3: "valid",
        4: "valid",
      });
    });
  });

  describe("commit", () => {
    it("imports only the selected valid rows, with provenance", () => {
      const result = commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers: [2, 5, 7, 8, 3],
      });

      expect(applicationImportResultSchema.parse(result)).toEqual(result);
      expect(result.importedCount).toBe(2);
      expect(result.skipped).toEqual([
        { rowNumber: 3, status: "duplicate" },
        { rowNumber: 7, status: "ambiguous" },
        { rowNumber: 8, status: "invalid" },
      ]);
      const apps = imported();
      expect(apps.map((app) => app.roleTitle).sort()).toEqual([
        "Senior Data Analyst",
        "مهندس بيانات",
      ]);
      for (const app of apps) {
        expect(applicationItemSchema.parse(app)).toBeTruthy();
      }
      const analyst = apps.find((app) => app.company === "Desert Mobility");
      expect(analyst?.importProvenance).toMatchObject({
        source: "spreadsheet",
        importId: result.importId,
        rowNumber: 2,
        selfReported: true,
        retrospective: true,
        originalDates: {
          applied: "2026-03-02",
          interview: null,
          followUp: "2026-03-16",
        },
        timeZone: "Asia/Dubai",
      });
      // Noon in Dubai (UTC+4) on the date written.
      expect(analyst?.submittedAt).toBe("2026-03-02T08:00:00.000Z");
    });

    it("keeps a missing date unknown", () => {
      commitApplicationImport(userA, { csv: fixture, rowNumbers: [5] });
      const [app] = imported();
      expect(app?.submittedAt).toBeNull();
      expect(app?.importProvenance?.originalDates.applied).toBeNull();
    });

    it("is safe to repeat: a second import adds nothing", () => {
      const rowNumbers = validRows(fixture);
      const first = commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers,
      });
      const second = commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers,
      });

      expect(first.importedCount).toBe(5);
      expect(second.importedCount).toBe(0);
      expect(second.skipped.every((s) => s.status === "duplicate")).toBe(true);
      expect(imported()).toHaveLength(5);
      expect(statusByRow(fixture)[2]).toBe("duplicate");
    });

    it("never records self-reported history as confirmed, approved or sent", async () => {
      commitApplicationImport(userA, { csv: fixture, rowNumbers: [2] });
      const [app] = imported();
      if (!app) throw new Error("expected an imported application");

      expect(app).toMatchObject({
        uiStatus: "Submission Uncertain",
        internalState: "SUBMITTED_UNVERIFIED",
        uncertaintyReason: SELF_REPORTED_REASON,
        receipt: null,
        tailoredDocumentId: null,
        approvedAt: null,
        approvedPayloadHash: null,
        followUpDueAt: null,
      });
      expect(getUserStore(userA).receipts).toHaveLength(0);

      expect(() =>
        approveApplicationForSubmission(userA, { applicationId: app.id }),
      ).toThrow(HttpException);
      expect(() =>
        recordApplicationSubmission(userA, {
          applicationId: app.id,
          hasConfirmationSignal: true,
          confirmationCode: "X1",
        }),
      ).toThrow(HttpException);
      expect(() =>
        confirmSubmissionWithEvidence(userA, {
          applicationId: app.id,
          confirmationCode: "X1",
        }),
      ).toThrow(HttpException);
      expect(() =>
        transitionApplicationStatus(userA, {
          applicationId: app.id,
          targetUiStatus: "Confirmed",
          reason: "imported",
        }),
      ).toThrow(HttpException);
    });

    it("shows a due follow-up as the candidate's own reminder, not an outreach", () => {
      commitApplicationImport(userA, { csv: fixture, rowNumbers: [2, 4] });
      const due = imported().find(
        (app) => app.roleTitle === "Senior Data Analyst",
      );

      // 09:00 in Dubai on 2026-03-16.
      expect(due?.replyTracking?.personalReminder).toEqual({
        at: "2026-03-16T05:00:00.000Z",
        timeZone: "Asia/Dubai",
      });
      expect(due && outstandingReminder(due)).toBe("2026-03-16T05:00:00.000Z");
      // No automatic follow-up draft is scheduled for imported history.
      expect(listFollowUpsAndInterviews(userA).followUpsDue).toEqual([]);
    });

    it("never counts self-reported stages as employer replies or as applied today", () => {
      commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers: validRows(fixture),
      });
      const analytics = getApplicationAnalytics(userA);
      expect(analytics.replyCounts).toEqual({
        acknowledgement: 0,
        substantive: 0,
        interview: 0,
        confirmedRejection: 0,
      });
      expect(analytics.avgResponseDays).toBeNull();
      expect(getTodayDashboardForUser(userA).metrics.appliedTodayCount).toBe(0);
      // One deterministic event per application, so a raced import cannot
      // add a second one.
      for (const app of imported()) {
        expect(app.events.map((event) => event.id)).toEqual([
          app.id.replace(/^app-imp-/, "evt-imp-"),
        ]);
      }
    });

    it("keeps imported roles out of job discovery", () => {
      commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers: validRows(fixture),
      });
      const jobIds = new Set(imported().map((app) => app.jobId));
      expect(
        listJobsWithFitForUser(userA).filter((job) => jobIds.has(job.id)),
      ).toEqual([]);
      for (const jobId of jobIds) {
        expect(findVisibleJob(userA, jobId)).toBeDefined();
      }
    });
  });

  describe("candidate isolation, export and erasure", () => {
    it("keeps one candidate's import invisible to another", () => {
      commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers: validRows(fixture),
      });
      const jobIds = imported(userA).map((app) => app.jobId);

      expect(getUserStore(userB).applications).toHaveLength(0);
      for (const jobId of jobIds) {
        expect(findVisibleJob(userB, jobId)).toBeUndefined();
      }
      // B's own import of the same file is not a duplicate of A's.
      expect(validRows(fixture)).toEqual([]);
      expect(validRows(fixture, userB)).toEqual([2, 4, 5, 6, 10]);
      commitApplicationImport(userB, {
        csv: fixture,
        rowNumbers: [2],
      });
      expect(imported(userB)[0]?.jobId).not.toBe(
        imported(userA).find((app) => app.importProvenance?.rowNumber === 2)
          ?.jobId,
      );
    });

    it("exports imported history and erases it with the account data", async () => {
      commitApplicationImport(userA, {
        csv: fixture,
        rowNumbers: validRows(fixture),
      });
      const jobIds = imported().map((app) => app.jobId);

      const exported = exportCandidateData(userA).applications;
      expect(exported.filter((app) => app.importProvenance)).toHaveLength(5);

      await eraseCandidateData(userA);
      expect(getUserStore(userA).applications).toHaveLength(0);
      for (const jobId of jobIds) {
        expect(findVisibleJob(userA, jobId)).toBeUndefined();
      }
    });
  });

  describe("staged failure and retry", () => {
    beforeEach(() => {
      process.env.DATABASE_URL = "postgres://mocked-for-import-tests";
    });

    it("adds nothing when the durable write fails, and imports once on retry", async () => {
      const rowNumbers = validRows(fixture);
      sync.outcomes = ["down"];

      await expect(
        inRequestScope(async () =>
          commitWorkspaceChange(userA, () =>
            commitApplicationImport(userA, { csv: fixture, rowNumbers }),
          ),
        ),
      ).rejects.toThrow("database unavailable");

      const retried = await inRequestScope(async () => {
        const result = await commitWorkspaceChange(userA, () =>
          commitApplicationImport(userA, { csv: fixture, rowNumbers }),
        );
        return { result, count: imported().length };
      });
      expect(retried.result.importedCount).toBe(5);
      expect(retried.count).toBe(5);
    });

    it("re-applies the import once after a conflicting write", async () => {
      const rowNumbers = validRows(fixture);
      sync.outcomes = ["conflict"];

      const result = await inRequestScope(async () => {
        const commit = await commitWorkspaceChange(userA, () =>
          commitApplicationImport(userA, { csv: fixture, rowNumbers }),
        );
        return { commit, count: imported().length };
      });
      expect(sync.calls).toBe(2);
      expect(result.commit.importedCount).toBe(5);
      expect(result.count).toBe(5);
    });
  });

  describe("HTTP routes", () => {
    beforeEach(async () => {
      await updateCandidateConsent(userA, {
        dataProcessingConsent: true,
        aiAnalysisConsent: false,
      });
    });

    it("previews, then imports the selected rows for the signed-in candidate", async () => {
      const previewRes = await post("/applications/import/preview", {
        csv: fixture,
      });
      expect(previewRes.status).toBe(200);
      const preview = applicationImportPreviewSchema.parse(
        await previewRes.json(),
      );
      expect(preview.rows).toHaveLength(10);

      const commitRes = await post("/applications/import/commit", {
        csv: fixture,
        rowNumbers: [4, 6],
      });
      expect(commitRes.status).toBe(200);
      const result = applicationImportResultSchema.parse(
        await commitRes.json(),
      );
      expect(result.importedCount).toBe(2);
      expect(imported(userA)).toHaveLength(2);
      expect(getUserStore(userB).applications).toHaveLength(0);
    });

    it("rejects an empty selection and an oversized file", async () => {
      expect(
        (
          await post("/applications/import/commit", {
            csv: fixture,
            rowNumbers: [],
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post("/applications/import/preview", {
            csv: "x".repeat(262_145),
          })
        ).status,
      ).toBe(400);
    });
  });
});

describe("import parsing helpers", () => {
  it("parses quoted fields, escaped quotes and newlines", () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\n1,2,3')).toEqual([
      ["a", "b, c", 'say "hi"\nthere'],
      ["1", "2", "3"],
    ]);
  });

  it("never guesses a date that reads two ways", () => {
    expect(parseImportDate("03/04/2026")).toEqual({ kind: "ambiguous" });
    expect(parseImportDate("13/04/2026")).toEqual({
      kind: "ok",
      date: "2026-04-13",
    });
    expect(parseImportDate("04/13/2026")).toEqual({
      kind: "ok",
      date: "2026-04-13",
    });
    expect(parseImportDate("05/05/2026")).toEqual({
      kind: "ok",
      date: "2026-05-05",
    });
    expect(parseImportDate("2026-02-30")).toEqual({ kind: "invalid" });
    expect(parseImportDate("next week")).toEqual({ kind: "invalid" });
    expect(parseImportDate("  ")).toEqual({ kind: "empty" });
  });

  it("places a local time in its time zone, across DST", () => {
    expect(zonedDateTimeIso("2026-03-16", "Asia/Riyadh", 9)).toBe(
      "2026-03-16T06:00:00.000Z",
    );
    expect(zonedDateTimeIso("2026-07-01", "America/Toronto", 9)).toBe(
      "2026-07-01T13:00:00.000Z",
    );
    expect(zonedDateTimeIso("2026-01-15", "America/Toronto", 9)).toBe(
      "2026-01-15T14:00:00.000Z",
    );
  });
});
