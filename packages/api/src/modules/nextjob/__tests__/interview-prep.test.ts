import { beforeEach, describe, expect, it } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";

import {
  completeMockSession,
  deleteInterviewStory,
  generateQuestionBank,
  listInterviewStories,
  listUpcomingInterviews,
  listMockSessions,
  startMockSession,
  submitMockAnswer,
  suggestStoriesFromClaims,
  upsertInterviewStory,
} from "../interview-service";
import {
  resetStoreForTesting,
  getGlobalJobCatalog,
  getUserStore,
} from "../store";

const USER_A = "user-a";
const USER_B = "user-b";

beforeEach(() => {
  resetStoreForTesting();
});

const seedVerifiedClaim = (
  userId: string,
  overrides: Partial<{
    category: "experience" | "project" | "achievement";
    verificationStatus: "verified" | "pending_review";
    metrics: string[];
    title: string;
    organization: string | null;
  }> = {},
): void => {
  const store = getUserStore(userId);
  store.claims.push({
    id: `claim-${store.claims.length + 1}-${userId}`,
    userId,
    profileId: store.profile.id,
    evidenceId: null,
    category: overrides.category ?? "experience",
    title: overrides.title ?? "Senior Software Engineer",
    organization: overrides.organization ?? null,
    location: "Remote",
    startDate: "2022-03",
    endDate: null,
    isCurrent: true,
    description: "Led the migration to a modular TypeScript platform.",
    skills: ["TypeScript", "PostgreSQL"],
    metrics: overrides.metrics ?? ["Improved p95 API latency by 42%"],
    verificationStatus: overrides.verificationStatus ?? "verified",
    confidence: 0.95,
    conflictWithClaimId: null,
    conflictDetails: null,
    updatedAt: new Date().toISOString(),
  });
};

describe("Interview prep: STAR stories", () => {
  it("creates and updates a story in place", () => {
    const created = upsertInterviewStory(USER_A, {
      title: "Latency win",
      situation: "API p95 was degrading under peak load.",
      task: "Own the performance workstream.",
      action: "Introduced caching and query batching.",
      result: "Cut p95 latency by 42%.",
      sourceClaimIds: [],
    });

    expect(created.id).toMatch(/^story-/);
    expect(listInterviewStories(USER_A)).toHaveLength(1);

    const updated = upsertInterviewStory(USER_A, {
      id: created.id,
      title: "Latency win (updated)",
      situation: "API p95 was degrading.",
      task: "Own performance.",
      action: "Caching + batching.",
      result: "42% p95 reduction.",
      sourceClaimIds: ["claim-1"],
    });

    expect(updated.id).toBe(created.id);
    expect(updated.sourceClaimIds).toEqual(["claim-1"]);
    expect(listInterviewStories(USER_A)).toHaveLength(1);
  });

  it("deletes an owned story and returns 404 for a missing one", () => {
    const created = upsertInterviewStory(USER_A, {
      title: "Story",
      situation: "S",
      task: "T",
      action: "A",
      result: "R",
      sourceClaimIds: [],
    });

    expect(deleteInterviewStory(USER_A, created.id)).toBe(true);
    expect(listInterviewStories(USER_A)).toHaveLength(0);

    expect(() => deleteInterviewStory(USER_A, "story-missing")).toThrowError(
      expect.objectContaining({ status: HttpStatusCode.NOT_FOUND }),
    );
  });

  it("keeps stores isolated: user B never sees user A stories", () => {
    upsertInterviewStory(USER_A, {
      title: "A story",
      situation: "S",
      task: "T",
      action: "A",
      result: "R",
      sourceClaimIds: [],
    });

    expect(listInterviewStories(USER_B)).toHaveLength(0);
  });
});

describe("Interview prep: suggestions from verified claims", () => {
  // Test-env stores are seeded with verified claims; assert on the uniquely
  // seeded titles instead of exact list sizes.
  it("derives suggestions from verified claims with metrics only", () => {
    seedVerifiedClaim(USER_A, {
      metrics: ["42% p95 reduction"],
      title: "Latency Rescue Lead",
    });
    seedVerifiedClaim(USER_A, {
      category: "achievement",
      metrics: [],
      title: "Mentored interns without metrics",
    });
    seedVerifiedClaim(USER_A, {
      verificationStatus: "pending_review",
      metrics: ["Unverified metric"],
      title: "Pending certification claim",
    });

    const suggestions = suggestStoriesFromClaims(USER_A);
    const titles = suggestions.map((suggestion) => suggestion.title);
    expect(titles).toContain("Latency Rescue Lead");
    expect(titles).not.toContain("Mentored interns without metrics");
    expect(titles).not.toContain("Pending certification claim");

    const latency = suggestions.find(
      (suggestion) => suggestion.title === "Latency Rescue Lead",
    );
    expect(latency?.result).toContain("42% p95");
    expect(latency?.sourceClaimIds).toHaveLength(1);
  });

  it("caps suggestions at the documented maximum", () => {
    const suggestions = suggestStoriesFromClaims(USER_A);
    expect(suggestions.length).toBeLessThanOrEqual(6);
  });
});

describe("Interview prep: question bank", () => {
  it("returns the deterministic behavioral bank without AI", async () => {
    const { questions } = await generateQuestionBank(USER_A, { useAi: false });
    expect(questions.length).toBeGreaterThanOrEqual(8);
    expect(
      questions.every((question) => question.category === "behavioral"),
    ).toBe(true);
  });

  it("adds role/company questions from the linked application's job", async () => {
    const store = getUserStore(USER_A);
    const job = getGlobalJobCatalog().find((item) => item.status === "active");
    if (!job) {
      throw new Error("Catalog should not be empty after reset");
    }
    store.applications.push({
      id: "app-1",
      userId: USER_A,
      jobId: job.id,
      tailoredDocumentId: null,
      company: job.company,
      roleTitle: job.title,
      sourceUrl: job.sourceUrl,
      uiStatus: "Ready",
      internalState: "READY_FOR_REVIEW",
      approvedPayloadHash: null,
      approvedAt: null,
      approvedByUserId: null,
      submittedAt: null,
      uncertaintyReason: null,
      followUpDueAt: null,
      interviewScheduledAt: null,
      offerDetails: null,
      notes: null,
      receipt: null,
      events: [],
      updatedAt: new Date().toISOString(),
    });

    const { questions } = await generateQuestionBank(USER_A, {
      applicationId: "app-1",
      useAi: false,
    });
    const derived = questions.filter(
      (question) => question.category !== "behavioral",
    );
    expect(derived.length).toBeGreaterThan(0);
    expect(derived[0]?.text).toContain("Describe your experience with");
  });

  it("returns 404 for an unknown application id", async () => {
    await expect(
      generateQuestionBank(USER_A, { applicationId: "app-missing" }),
    ).rejects.toThrowError(
      expect.objectContaining({ status: HttpStatusCode.NOT_FOUND }),
    );
  });
});

describe("Interview prep: mock sessions", () => {
  it("scores a strong answer higher than a weak one", async () => {
    seedVerifiedClaim(USER_A, { organization: "CloudScale Technologies" });
    const session = startMockSession(USER_A, {
      jobTitle: "Senior Engineer",
      questions: ["Describe a production system you architected."],
    });

    const strong = await submitMockAnswer(USER_A, {
      sessionId: session.id,
      question: "Describe a production system you architected.",
      answer:
        "At CloudScale Technologies I led the migration of our monolith to a " +
        "modular TypeScript platform serving 120,000 monthly users. My task " +
        "was to cut latency without freezing feature work, so I introduced " +
        "query batching and caching, which improved p95 API latency by 42% " +
        "while the team kept shipping weekly. The result was a 42% latency " +
        "improvement and a platform the team still builds on today.",
    });

    const weakSession = startMockSession(USER_A, {
      questions: ["Describe a production system you architected."],
    });
    const weak = await submitMockAnswer(USER_A, {
      sessionId: weakSession.id,
      question: "Describe a production system you architected.",
      answer: "I did some stuff. It went fine.",
    });

    expect(strong.scores.starCompleteness).toBeGreaterThan(
      weak.scores.starCompleteness,
    );
    expect(strong.scores.specificity).toBeGreaterThan(weak.scores.specificity);
  });

  it("completes a session with final aggregate scores and lists newest first", async () => {
    const first = startMockSession(USER_A, {
      questions: ["Q1?"],
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = startMockSession(USER_A, {
      questions: ["Q2?"],
    });

    await submitMockAnswer(USER_A, {
      sessionId: second.id,
      question: "Q2?",
      answer: "A solid, reasonably detailed answer with a 30% metric outcome.",
    });

    const completed = completeMockSession(USER_A, second.id);
    expect(completed.completedAt).not.toBeNull();

    const sessions = listMockSessions(USER_A);
    expect(sessions.map((session) => session.id)).toEqual([
      second.id,
      first.id,
    ]);
  });
});

describe("Interview prep: mock session guards", () => {
  it("404s an unknown applicationId instead of poisoning the session FK", () => {
    expect(() =>
      startMockSession(USER_A, {
        applicationId: "app-does-not-exist",
        questions: ["Q1"],
      }),
    ).toThrowError(
      expect.objectContaining({ status: HttpStatusCode.NOT_FOUND }),
    );
    expect(getUserStore(USER_A).interviewSessions).toHaveLength(0);
  });

  it("404s upsertInterviewStory when id does not match an existing story", () => {
    expect(() =>
      upsertInterviewStory(USER_A, {
        id: "story-missing",
        title: "Missing story",
        situation: "S",
        task: "T",
        action: "A",
        result: "R",
        sourceClaimIds: [],
      }),
    ).toThrowError(
      expect.objectContaining({ status: HttpStatusCode.NOT_FOUND }),
    );
    expect(listInterviewStories(USER_A)).toHaveLength(0);
  });

  it("evicts oldest sessions beyond the per-user cap", () => {
    const store = getUserStore(USER_A);
    for (let index = 0; index < 55; index += 1) {
      startMockSession(USER_A, { questions: [`Q${index}`] });
    }
    expect(store.interviewSessions.length).toBeLessThanOrEqual(50);
  });

  it("400s submitMockAnswer on completed sessions or once all questions are answered", async () => {
    const answeredSession = startMockSession(USER_A, {
      questions: ["Q1"],
    });
    await submitMockAnswer(USER_A, {
      sessionId: answeredSession.id,
      question: "Q1",
      answer: "Concrete outcome with a 25% latency improvement.",
    });

    await expect(
      submitMockAnswer(USER_A, {
        sessionId: answeredSession.id,
        question: "Q1",
        answer: "Extra answer past question count.",
      }),
    ).rejects.toThrowError(
      expect.objectContaining({ status: HttpStatusCode.BAD_REQUEST }),
    );

    const completedSession = startMockSession(USER_A, {
      questions: ["Q1", "Q2"],
    });
    completeMockSession(USER_A, completedSession.id);

    await expect(
      submitMockAnswer(USER_A, {
        sessionId: completedSession.id,
        question: "Q1",
        answer: "Answer after completion.",
      }),
    ).rejects.toThrowError(
      expect.objectContaining({ status: HttpStatusCode.BAD_REQUEST }),
    );
  });

  it("replays the stored result for a duplicate last answer instead of 400ing", async () => {
    const session = startMockSession(USER_A, {
      questions: ["Q1", "Q2"],
    });
    const first = await submitMockAnswer(USER_A, {
      sessionId: session.id,
      question: "Q1",
      answer: "Concrete outcome with a 25% latency improvement.",
    });

    // Lost-response retry: same question and answer replays, does not append.
    const replay = await submitMockAnswer(USER_A, {
      sessionId: session.id,
      question: "Q1",
      answer: "Concrete outcome with a 25% latency improvement.",
    });
    expect(replay.session.answers).toHaveLength(1);
    expect(replay.scores).toEqual(first.scores);

    // Same question with different answer text is still a mismatch.
    await expect(
      submitMockAnswer(USER_A, {
        sessionId: session.id,
        question: "Q1",
        answer: "A different rewrite of the same answer.",
      }),
    ).rejects.toThrowError(
      expect.objectContaining({ status: HttpStatusCode.BAD_REQUEST }),
    );
  });
});

const seedApplication = (
  userId: string,
  overrides: Partial<{
    id: string;
    uiStatus: "Ready" | "Interview" | "Offer";
    interviewScheduledAt: string | null;
    tailoredDocumentId: string | null;
    roleTitle: string;
  }> = {},
): void => {
  const job = getGlobalJobCatalog().find((item) => item.status === "active");
  if (!job) {
    throw new Error("Catalog should not be empty after reset");
  }
  getUserStore(userId).applications.push({
    id: overrides.id ?? "app-1",
    userId,
    jobId: job.id,
    tailoredDocumentId: overrides.tailoredDocumentId ?? null,
    company: job.company,
    roleTitle: overrides.roleTitle ?? job.title,
    sourceUrl: job.sourceUrl,
    uiStatus: overrides.uiStatus ?? "Interview",
    internalState: "INTERVIEW",
    approvedPayloadHash: null,
    approvedAt: null,
    approvedByUserId: null,
    submittedAt: null,
    uncertaintyReason: null,
    followUpDueAt: null,
    interviewScheduledAt: overrides.interviewScheduledAt ?? null,
    offerDetails: null,
    notes: null,
    receipt: null,
    events: [],
    updatedAt: new Date().toISOString(),
  });
};

const seedTailoredDocument = (
  userId: string,
  id: string,
  status: "draft" | "approved",
): void => {
  const now = new Date().toISOString();
  getUserStore(userId).tailoredDocuments.push({
    id,
    userId,
    jobId: "job-1",
    title: "Platform Engineer CV",
    language: "en",
    targetRole: "Platform Engineer",
    targetCompany: "Acme",
    summary: "",
    statements: [],
    coverLetter: null,
    sourceClaimIds: [],
    unsupportedClaimCount: 0,
    validationPassed: true,
    payloadHash: "hash",
    status,
    approvedAt: status === "approved" ? now : null,
    updatedAt: now,
  });
};

describe("Interview prep: upcoming interviews", () => {
  it("lists only interview-stage applications, soonest first, undated last", () => {
    seedApplication(USER_A, { id: "app-ready", uiStatus: "Ready" });
    seedApplication(USER_A, { id: "app-undated" });
    seedApplication(USER_A, {
      id: "app-later",
      interviewScheduledAt: "2026-12-20T15:00:00.000Z",
    });
    seedApplication(USER_A, {
      id: "app-sooner",
      interviewScheduledAt: "2026-12-12T09:30:00.000Z",
    });
    seedApplication(USER_B, { id: "app-other-user" });

    expect(
      listUpcomingInterviews(USER_A).map((item) => item.applicationId),
    ).toEqual(["app-sooner", "app-later", "app-undated"]);
  });

  it("labels an approved CV as approved, and omits CVs that are not approved", () => {
    seedApplication(USER_A, { id: "app-no-cv" });
    seedApplication(USER_A, { id: "app-cv", tailoredDocumentId: "doc-1" });
    seedApplication(USER_A, { id: "app-draft", tailoredDocumentId: "doc-2" });
    seedTailoredDocument(USER_A, "doc-1", "approved");
    seedTailoredDocument(USER_A, "doc-2", "draft");

    const byId = new Map(
      listUpcomingInterviews(USER_A).map((item) => [item.applicationId, item]),
    );

    expect(byId.get("app-cv")?.cv).toEqual({
      documentId: "doc-1",
      title: "Platform Engineer CV",
      source: "approved",
    });
    expect(byId.get("app-draft")?.cv).toBeNull();
    expect(byId.get("app-no-cv")?.cv).toBeNull();
  });

  it("keeps an interview without a CV or date usable for questions and mock sessions", async () => {
    seedApplication(USER_A, { id: "app-bare", roleTitle: "Data Engineer" });

    const { questions } = await generateQuestionBank(USER_A, {
      applicationId: "app-bare",
    });
    const session = startMockSession(USER_A, {
      applicationId: "app-bare",
      jobTitle: "Data Engineer",
      questions: questions.slice(0, 1).map((question) => question.text),
    });

    expect(questions.some((q) => q.category !== "behavioral")).toBe(true);
    expect(session.applicationId).toBe("app-bare");
    expect(session.jobTitle).toBe("Data Engineer");
  });
});
