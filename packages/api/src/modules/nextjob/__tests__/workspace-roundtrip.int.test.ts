import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { commitApplicationImport } from "../application-import-service";
import { saveApplicationReply } from "../application-replies";
import {
  approveApplicationForSubmission,
  confirmSubmissionWithEvidence,
  createOrPrepareApplication,
  recordApplicationSubmission,
  transitionApplicationStatus,
  verifySubmissionReceipt,
} from "../applications-service";
import {
  updateCandidateContact,
  updateCareerPreferences,
  upsertReusableAnswer,
} from "../career-service";
import {
  registerPushDevice,
  updateNotificationPreferences,
} from "../network-service";
import {
  eraseCandidateData,
  exportCandidateData,
  updateCandidateConsent,
} from "../privacy-service";
import { getUserStore, resetStoreForTesting } from "../store";
import { getTodayActionQueue } from "../today-service";
import {
  processAtsWebhookEventDurably,
  resetWebhookDedupForTesting,
} from "../webhook-service";
import { commitWorkspaceChange, runWithWorkspace } from "../workspace-context";

/**
 * Fields that used to live only in process memory survive a cold instance
 * (M1c). Runs only with NEXTJOB_TEST_DATABASE_URL pointing at a disposable,
 * migrated database; test users are deleted afterwards and rows cascade.
 */
const TEST_DATABASE_URL = process.env.NEXTJOB_TEST_DATABASE_URL;

const simulateColdInstance = () => resetStoreForTesting();

/** Reads `read()` as a fresh instance would, after dropping process state. */
const readCold = async <T>(userId: string, read: () => T) => {
  simulateColdInstance();
  return runWithWorkspace(userId, async () => read());
};

describe.skipIf(!TEST_DATABASE_URL)(
  "workspace fields survive a cold instance (M1c)",
  () => {
    const userIds: string[] = [];

    const createTestUser = async (): Promise<string> => {
      const { db } = await import("@workspace/db/server");
      const { user } = await import("@workspace/db/schema");
      const id = `it-${randomUUID()}`;
      await db.insert(user).values({
        id,
        name: "Round Trip Test",
        email: `${id}@example.test`,
        emailVerified: true,
      });
      userIds.push(id);
      return id;
    };

    beforeAll(() => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;
    });

    beforeEach(() => {
      simulateColdInstance();
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    afterAll(async () => {
      if (userIds.length > 0) {
        const { db } = await import("@workspace/db/server");
        const { user } = await import("@workspace/db/schema");
        const { inArray } = await import("@workspace/db");
        await db.delete(user).where(inArray(user.id, userIds));
      }
      delete process.env.DATABASE_URL;
    });

    it("keeps the notification time zone and language (M3e)", async () => {
      const userId = await createTestUser();
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          updateNotificationPreferences(userId, {
            timeZone: "Asia/Dubai",
            locale: "ar",
          }),
        ),
      );
      const cold = await readCold(
        userId,
        () => getUserStore(userId).notificationState,
      );
      expect(cold.timeZone).toBe("Asia/Dubai");
      expect(cold.locale).toBe("ar");
      // What the phone reports persists on the device, apart from settings.
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          registerPushDevice(userId, {
            expoToken: `ExponentPushToken[${userId}]`,
            platform: "ios",
            timeZone: "Europe/Madrid",
            locale: "es",
          }),
        ),
      );
      const afterDevice = await readCold(
        userId,
        () => getUserStore(userId).notificationState,
      );
      expect(afterDevice.timeZone).toBe("Asia/Dubai");
      const devices = await readCold(
        userId,
        () => getUserStore(userId).pushDevices,
      );
      expect(devices).toMatchObject([
        { timeZone: "Europe/Madrid", locale: "es" },
      ]);
    });

    it("keeps imported application history with its provenance (#576)", async () => {
      const userId = await createTestUser();
      const csv = [
        "role,company,stage,applied_date,follow_up_date,time_zone",
        "مهندس بيانات,شركة الخليج للطاقة,applied,2026-03-02,2026-03-16,Asia/Riyadh",
        "Backend Engineer,Maple Commerce,rejected,,,",
      ].join("\n");
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          commitApplicationImport(userId, { csv, rowNumbers: [2, 3] }),
        ),
      );

      const cold = await readCold(userId, () =>
        getUserStore(userId).applications.map((app) => ({
          roleTitle: app.roleTitle,
          company: app.company,
          uiStatus: app.uiStatus,
          submittedAt: app.submittedAt,
          receipt: app.receipt,
          reminder: app.replyTracking?.personalReminder ?? null,
          provenance: app.importProvenance,
        })),
      );
      expect(cold).toHaveLength(2);
      expect(
        cold.find((app) => app.company === "شركة الخليج للطاقة"),
      ).toMatchObject({
        roleTitle: "مهندس بيانات",
        uiStatus: "Submission Uncertain",
        submittedAt: "2026-03-02T09:00:00.000Z",
        receipt: null,
        reminder: { at: "2026-03-16T06:00:00.000Z", timeZone: "Asia/Riyadh" },
        provenance: {
          source: "spreadsheet",
          selfReported: true,
          retrospective: true,
          originalDates: { applied: "2026-03-02", followUp: "2026-03-16" },
        },
      });
      expect(
        cold.find((app) => app.company === "Maple Commerce"),
      ).toMatchObject({ submittedAt: null, reminder: null });

      // A repeat import on a cold instance adds nothing.
      const repeat = await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          commitApplicationImport(userId, { csv, rowNumbers: [2, 3] }),
        ),
      );
      expect(repeat.importedCount).toBe(0);
    });

    it("keeps the contact details, and clears one that is removed (M3b)", async () => {
      const userId = await createTestUser();
      const contact = {
        phone: "+971 50 123 4567",
        linkedinUrl: "https://www.linkedin.com/in/example",
        githubUrl: "https://github.com/example",
        portfolioUrl: "",
      };
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          updateCandidateContact(userId, contact),
        ),
      );
      expect(
        await readCold(userId, () => getUserStore(userId).profile.contact),
      ).toEqual(contact);

      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          updateCandidateContact(userId, { ...contact, phone: "" }),
        ),
      );
      expect(
        await readCold(userId, () => getUserStore(userId).profile.contact),
      ).toEqual({ ...contact, phone: "" });
    });

    it("keeps every work mode, the automation limits and the pause flag", async () => {
      const userId = await createTestUser();

      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => {
          const current = getUserStore(userId).preferences;
          updateCareerPreferences(userId, {
            ...current,
            workModes: ["remote", "hybrid"],
            requireApprovalForProfileChanges: false,
            automationMode: "auto_apply",
            autoApplyMinMatchScore: 91,
            dailyApplicationCap: 7,
            autoApplyKeywords: ["typescript", "platform"],
          });
          getUserStore(userId).automationPaused = true;
        }),
      );

      const cold = await readCold(userId, () => ({
        preferences: getUserStore(userId).preferences,
        automationPaused: getUserStore(userId).automationPaused,
      }));
      expect(cold.preferences.workModes).toEqual(["remote", "hybrid"]);
      expect(cold.preferences.requireApprovalForProfileChanges).toBe(false);
      expect(cold.preferences.automationMode).toBe("auto_apply");
      expect(cold.preferences.autoApplyMinMatchScore).toBe(91);
      expect(cold.preferences.dailyApplicationCap).toBe(7);
      expect(cold.preferences.autoApplyKeywords).toEqual([
        "typescript",
        "platform",
      ]);
      expect(cold.automationPaused).toBe(true);
    });

    it("reads a legacy preference row through its single work_mode", async () => {
      const userId = await createTestUser();
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => {
          const current = getUserStore(userId).preferences;
          updateCareerPreferences(userId, {
            ...current,
            workModes: ["hybrid"],
          });
        }),
      );

      // Rewind to the shape rows had before work_modes existed.
      const { db } = await import("@workspace/db/server");
      const { careerPreference } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db
        .update(careerPreference)
        .set({ workModes: [] })
        .where(eq(careerPreference.userId, userId));

      expect(
        await readCold(
          userId,
          () => getUserStore(userId).preferences.workModes,
        ),
      ).toEqual(["hybrid"]);
    });

    it("keeps reusable answers, including their approval state", async () => {
      const userId = await createTestUser();
      const pattern = `Why this company? ${randomUUID()}`;

      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          upsertReusableAnswer(userId, {
            questionCategory: "motivation",
            questionPattern: pattern,
            verifiedAnswer:
              "Because the role matches my verified platform work.",
            isApprovedForReuse: false,
          }),
        ),
      );

      const answers = await readCold(
        userId,
        () => getUserStore(userId).reusableAnswers,
      );
      const saved = answers.find(
        (answer) => answer.questionPattern === pattern,
      );
      expect(saved).toMatchObject({
        questionCategory: "motivation",
        verifiedAnswer: "Because the role matches my verified platform work.",
        isApprovedForReuse: false,
      });
    });

    it("keeps the application timeline in order", async () => {
      const userId = await createTestUser();

      const { applicationId, events } = await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () => {
          const { application } = createOrPrepareApplication(userId, {
            jobId: "job-remotive-101",
            language: "en",
          });
          const updated = transitionApplicationStatus(userId, {
            applicationId: application.id,
            targetUiStatus: "Interview",
            reason: "Recruiter scheduled a call.",
          });
          return {
            applicationId: application.id,
            events: updated.events.map((event) => ({
              id: event.id,
              toState: event.toState,
              reason: event.reason,
            })),
          };
        }),
      );
      expect(events.length).toBeGreaterThanOrEqual(2);

      const coldEvents = await readCold(userId, () =>
        getUserStore(userId)
          .applications.find((app) => app.id === applicationId)
          ?.events.map((event) => ({
            id: event.id,
            toState: event.toState,
            reason: event.reason,
          })),
      );
      // Same events, same newest-first order.
      expect(coldEvents).toEqual(events);
    });

    it("isolates an unassigned signed delivery, then persists the candidate's choice, retries, export and erasure", async () => {
      const userId = await createTestUser();
      const stranger = await createTestUser();
      await updateCandidateConsent(userId, { dataProcessingConsent: true });
      const appId = await runWithWorkspace(userId, () =>
        commitWorkspaceChange(
          userId,
          () =>
            createOrPrepareApplication(userId, {
              jobId: "job-remotive-101",
              language: "ar",
            }).application.id,
        ),
      );
      const delivery = {
        id: randomUUID(),
        organization_id: 400,
        action: "reject_candidate",
        payload: {
          application: {
            id: 75002,
            rejected_at: "2026-11-21T08:00:00Z",
            jobs: [{ name: "Synthetic role" }],
            candidate: {
              email_addresses: [{ value: `${userId}@example.test` }],
            },
          },
        },
      };
      expect(
        (await processAtsWebhookEventDurably("greenhouse", delivery)).handled,
      ).toBe(false);
      resetWebhookDedupForTesting();
      await processAtsWebhookEventDurably("greenhouse", delivery);
      const pending = await readCold(
        userId,
        () => getUserStore(userId).pendingEmployerReplies,
      );
      expect(pending).toHaveLength(1);
      expect(
        await readCold(userId, () =>
          getTodayActionQueue(userId).some(
            (item) => item.kind === "replyInvitation",
          ),
        ),
      ).toBe(false);
      expect(
        await readCold(
          stranger,
          () => getUserStore(stranger).pendingEmployerReplies,
        ),
      ).toEqual([]);
      const choice = {
        action: "claim" as const,
        applicationId: appId,
        deliveryId: pending[0]!.id,
      };
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          saveApplicationReply(userId, choice),
        ),
      );
      resetWebhookDedupForTesting();
      expect(
        (await processAtsWebhookEventDurably("greenhouse", delivery)).handled,
      ).toBe(false);
      const secondRound = {
        action: "interview_scheduled",
        organization_id: 400,
        payload: {
          interview: {
            id: 315,
            application_id: 75002,
            status: "scheduled",
            starts_at: "2026-12-25T10:00:00Z",
            scheduled_at: "2026-12-02T16:00:00Z",
          },
        },
      };
      expect(
        (
          await processAtsWebhookEventDurably("greenhouse", {
            ...secondRound,
            organization_id: 401,
          })
        ).handled,
      ).toBe(false);
      expect(
        (await processAtsWebhookEventDurably("greenhouse", secondRound))
          .handled,
      ).toBe(true);
      resetWebhookDedupForTesting();
      expect(
        (await processAtsWebhookEventDurably("greenhouse", secondRound))
          .handled,
      ).toBe(false);
      const exported = await readCold(userId, () =>
        exportCandidateData(userId),
      );
      expect(exported.pendingEmployerReplies).toEqual([]);
      expect(
        exported.applications.find((app) => app.id === appId)?.replyTracking
          ?.entries,
      ).toHaveLength(2);
      expect(
        await readCold(
          userId,
          () =>
            getTodayActionQueue(userId).find(
              (item) => item.kind === "replyInvitation",
            )?.items[0]?.id,
        ),
      ).toBe(appId);
      const unconfirmed = {
        ...delivery,
        id: randomUUID(),
        payload: {
          application: { ...delivery.payload.application, id: 12999 },
        },
      };
      expect(
        (await processAtsWebhookEventDurably("greenhouse", unconfirmed))
          .handled,
      ).toBe(false);
      expect(
        await readCold(
          userId,
          () => exportCandidateData(userId).pendingEmployerReplies,
        ),
      ).toHaveLength(1);
      const addressedElsewhere = {
        ...unconfirmed,
        id: randomUUID(),
        applicationId: appId,
        payload: {
          application: {
            ...delivery.payload.application,
            candidate: {
              email_addresses: [{ value: `${stranger}@example.test` }],
            },
          },
        },
      };
      expect(
        (await processAtsWebhookEventDurably("greenhouse", addressedElsewhere))
          .handled,
      ).toBe(false);
      expect(
        await readCold(
          stranger,
          () => exportCandidateData(stranger).pendingEmployerReplies,
        ),
      ).toEqual([]);
      await eraseCandidateData(userId);
      const erased = await readCold(userId, () => exportCandidateData(userId));
      expect(erased.applications.some((app) => app.id === appId)).toBe(false);
      expect(erased.pendingEmployerReplies).toEqual([]);
    });

    it("keeps a keyed receipt verifiable across a cold instance", async () => {
      vi.stubEnv("RECEIPT_HMAC_SECRET", "r".repeat(40));
      const userId = await createTestUser();
      const applicationId = await runWithWorkspace(userId, async () => {
        const { application } = createOrPrepareApplication(userId, {
          jobId: "job-remotive-101",
          language: "en",
        });
        approveApplicationForSubmission(userId, {
          applicationId: application.id,
        });
        await commitWorkspaceChange(userId, () =>
          recordApplicationSubmission(userId, {
            applicationId: application.id,
            hasConfirmationSignal: true,
            confirmationCode: "CONF-RT-1",
            confirmationText: "Application received",
            submittedUrl: "https://jobs.example.test/apply/rt-1",
          }),
        );
        return application.id;
      });

      const issued = await runWithWorkspace(
        userId,
        async () =>
          getUserStore(userId).applications.find(
            (app) => app.id === applicationId,
          )?.receipt,
      );
      const receipt = await readCold(
        userId,
        () =>
          getUserStore(userId).applications.find(
            (app) => app.id === applicationId,
          )?.receipt,
      );
      // Every field survives verbatim, evidence included.
      expect(receipt).toEqual(issued);
      expect(receipt?.hashAlgorithm).toBe("hmac-sha256");
      expect(receipt?.keyId).toMatch(/^[0-9a-f]{16}$/);
      expect(receipt && verifySubmissionReceipt(receipt)).toEqual({
        verified: true,
        integrity: "keyed",
      });
    });

    it("persists a receipt re-issued with later employer evidence", async () => {
      vi.stubEnv("RECEIPT_HMAC_SECRET", "e".repeat(40));
      const userId = await createTestUser();
      const applicationId = await runWithWorkspace(userId, async () => {
        const { application } = createOrPrepareApplication(userId, {
          jobId: "job-remotive-101",
          language: "en",
        });
        approveApplicationForSubmission(userId, {
          applicationId: application.id,
        });
        await commitWorkspaceChange(userId, () =>
          recordApplicationSubmission(userId, {
            applicationId: application.id,
            hasConfirmationSignal: false,
          }),
        );
        return application.id;
      });

      simulateColdInstance();
      await runWithWorkspace(userId, () =>
        commitWorkspaceChange(userId, () =>
          confirmSubmissionWithEvidence(userId, {
            applicationId,
            confirmationText: "Reference RT-77 received.",
          }),
        ),
      );

      const receipt = await readCold(
        userId,
        () =>
          getUserStore(userId).applications.find(
            (app) => app.id === applicationId,
          )?.receipt,
      );
      expect(receipt?.verificationStatus).toBe("SUBMITTED_VERIFIED");
      expect(receipt?.confirmationText).toBe("Reference RT-77 received.");
      expect(receipt && verifySubmissionReceipt(receipt)).toEqual({
        verified: true,
        integrity: "keyed",
      });
    });

    it("orders legacy events that share a sequence by time", async () => {
      const userId = await createTestUser();
      const applicationId = await runWithWorkspace(userId, () =>
        commitWorkspaceChange(
          userId,
          () =>
            createOrPrepareApplication(userId, {
              jobId: "job-remotive-101",
              language: "en",
            }).application.id,
        ),
      );

      // Rows as written before sequences existed: all at sequence 0.
      const { db } = await import("@workspace/db/server");
      const { applicationEvent } = await import("@workspace/db/schema");
      const { eq } = await import("@workspace/db");
      await db
        .delete(applicationEvent)
        .where(eq(applicationEvent.applicationId, applicationId));
      const base = Date.now() - 60_000;
      await db.insert(applicationEvent).values(
        ["third", "first", "second"].map((label) => ({
          id: `evt-legacy-${label}-${randomUUID()}`,
          applicationId,
          userId,
          fromStatus: "",
          toStatus: label.toUpperCase(),
          reason: label,
          sequence: 0,
          createdAt: new Date(
            base + { first: 0, second: 1000, third: 2000 }[label]!,
          ),
        })),
      );

      const reasons = await readCold(userId, () =>
        getUserStore(userId)
          .applications.find((app) => app.id === applicationId)
          ?.events.map((event) => event.reason),
      );
      // Newest first, as the in-memory timeline keeps them.
      expect(reasons).toEqual(["third", "second", "first"]);
    });
  },
);
