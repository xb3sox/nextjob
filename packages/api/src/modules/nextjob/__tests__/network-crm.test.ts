import { beforeEach, describe, expect, it } from "vitest";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  createReferralRequest,
  deleteContact,
  findVouchMatches,
  generateOutreachDraft,
  getNotificationState,
  listContacts,
  listReferrals,
  registerPushDevice,
  transitionReferral,
  updateNotificationPreferences,
  upsertContact,
} from "../network-service";
import { updateCandidateConsent } from "../privacy-service";
import { getUserStore, resetStoreForTesting } from "../store";

import type { ApplicationItem } from "../store";

const USER_A = "network-user-a";
const USER_B = "network-user-b";

let contactCounter = 0;
let applicationCounter = 0;

const buildApplicationFixture = (
  overrides: Partial<ApplicationItem> & { userId?: string },
): ApplicationItem => {
  applicationCounter += 1;
  return {
    id: `app-fixture-${applicationCounter}`,
    userId: overrides.userId ?? USER_A,
    jobId: "job-fixture-1",
    tailoredDocumentId: null,
    company: "NovaPay",
    roleTitle: "Staff AI Platform Engineer",
    sourceUrl: "https://jobs.example.com/novapay/staff-ai-platform-engineer",
    uiStatus: "Confirmed",
    internalState: "SUBMITTED_VERIFIED",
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
    ...overrides,
  };
};

const expectHttpException = async (
  invoke: () => unknown,
  status: HttpStatusCode,
  code: string,
): Promise<void> => {
  try {
    await invoke();
    expect.unreachable(`Expected HttpException ${status} (${code})`);
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    if (error instanceof HttpException) {
      expect(error.status).toBe(status);
      expect(error.code).toBe(code);
    }
  }
};

const createContact = (userId: string, name = "Jamie Rivera") => {
  contactCounter += 1;
  return upsertContact(userId, {
    name,
    company: "Acme Cloud Systems",
    role: "Engineering Manager",
    relationship: "former_colleague",
    linkedApplicationIds: [],
  });
};

// NODE_ENV=test stores start empty (no seed data); outreach drafts highlight
// verified claims, so seed one deterministic verified experience claim.
const seedVerifiedClaim = (userId: string): void => {
  const store = getUserStore(userId);
  store.claims.unshift({
    id: `claim-seed-${userId}`,
    userId,
    profileId: store.profile.id,
    evidenceId: null,
    category: "experience",
    title: "Senior Full-Stack Engineer",
    organization: "CloudScale Technologies",
    location: "Remote",
    startDate: "2022-03",
    endDate: null,
    isCurrent: true,
    description:
      "Architected modular TypeScript services on Next.js and PostgreSQL.",
    skills: ["TypeScript", "Next.js", "PostgreSQL"],
    metrics: ["Improved p95 API latency by 42%"],
    verificationStatus: "verified",
    confidence: 0.95,
    conflictWithClaimId: null,
    conflictDetails: null,
    updatedAt: new Date().toISOString(),
  });
};

const createReferralForContact = (userId: string) => {
  const contact = createContact(userId);
  return createReferralRequest(userId, { contactId: contact.id });
};

beforeEach(() => {
  resetStoreForTesting();
  contactCounter = 0;
  applicationCounter = 0;
});

describe("Networking CRM: contacts", () => {
  it("creates a contact with defaults and lists it", async () => {
    const contact = createContact(USER_A);

    expect(contact.id).toMatch(/^contact-/);
    expect(contact.userId).toBe(USER_A);
    expect(contact.name).toBe("Jamie Rivera");
    expect(contact.company).toBe("Acme Cloud Systems");
    expect(contact.role).toBe("Engineering Manager");
    expect(contact.email).toBeNull();
    expect(contact.notes).toBeNull();
    expect(contact.relationship).toBe("former_colleague");
    expect(contact.linkedApplicationIds).toEqual([]);

    expect(listContacts(USER_A).map((item) => item.id)).toContain(contact.id);
  });

  it("updates an existing contact in place when the id matches", async () => {
    const contact = createContact(USER_A);

    const updated = upsertContact(USER_A, {
      id: contact.id,
      name: "Jamie Rivera-Lopez",
      relationship: "mentor",
      linkedApplicationIds: ["app-1"],
    });

    expect(updated.id).toBe(contact.id);
    expect(updated.name).toBe("Jamie Rivera-Lopez");
    expect(updated.relationship).toBe("mentor");
    expect(updated.linkedApplicationIds).toEqual(["app-1"]);
    expect(updated.company).toBeNull();
    expect(updated.updatedAt >= contact.updatedAt).toBe(true);
    expect(listContacts(USER_A)).toHaveLength(1);
  });

  it("returns 404 when updating a contact id that does not exist", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () =>
        upsertContact(USER_A, {
          id: "contact-does-not-exist",
          name: "Ghost",
          relationship: "connection",
        }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });

  it("returns 404 when another user updates or deletes a contact they do not own", async () => {
    const contact = createContact(USER_A);

    // Per-user stores: a contact id from user A's store is simply absent from
    // user B's store (house precedent — the P0 negative-auth suite asserts
    // assertResourceOwnership directly for the in-store ownership gate).
    await expectHttpException(
      () =>
        upsertContact(USER_B, {
          id: contact.id,
          name: "Hijacked Name",
          relationship: "connection",
        }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );

    await expectHttpException(
      () => deleteContact(USER_B, contact.id),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );

    expect(listContacts(USER_A)).toHaveLength(1);
  });

  it("deletes a contact and cascades to its referral requests", async () => {
    const contact = createContact(USER_A);
    const referral = createReferralRequest(USER_A, {
      contactId: contact.id,
    });
    const unrelatedContact = createContact(USER_A, "Other Person");
    const unrelatedReferral = createReferralRequest(USER_A, {
      contactId: unrelatedContact.id,
    });

    expect(deleteContact(USER_A, contact.id)).toBe(true);

    expect(listContacts(USER_A).map((item) => item.id)).toEqual([
      unrelatedContact.id,
    ]);
    expect(listReferrals(USER_A).map((item) => item.id)).toEqual([
      unrelatedReferral.id,
    ]);
    expect(listReferrals(USER_A).some((item) => item.id === referral.id)).toBe(
      false,
    );
  });

  it("returns 404 when deleting a missing contact", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () => deleteContact(USER_A, "contact-missing"),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });
});

describe("Networking CRM: referral requests", () => {
  it("creates a draft referral with explicit job fields", async () => {
    const contact = createContact(USER_A);

    const referral = createReferralRequest(USER_A, {
      contactId: contact.id,
      jobTitle: "Senior Full-Stack Engineer",
      company: "Orbit Design Labs",
    });

    expect(referral.id).toMatch(/^ref-/);
    expect(referral.userId).toBe(USER_A);
    expect(referral.contactId).toBe(contact.id);
    expect(referral.status).toBe("draft");
    expect(referral.applicationId).toBeNull();
    expect(referral.outreachDraft).toBeNull();
    expect(referral.jobTitle).toBe("Senior Full-Stack Engineer");
    expect(referral.company).toBe("Orbit Design Labs");
    expect(referral.sentAt).toBeNull();
    expect(referral.respondedAt).toBeNull();
  });

  it("defaults job title and company from the linked application", async () => {
    const contact = createContact(USER_A);
    const application = buildApplicationFixture({});
    getUserStore(USER_A).applications.push(application);

    const referral = createReferralRequest(USER_A, {
      contactId: contact.id,
      applicationId: application.id,
    });

    expect(referral.applicationId).toBe(application.id);
    expect(referral.jobTitle).toBe("Staff AI Platform Engineer");
    expect(referral.company).toBe("NovaPay");
  });

  it("lets explicit payload fields override the linked application defaults", async () => {
    const contact = createContact(USER_A);
    const application = buildApplicationFixture({});
    getUserStore(USER_A).applications.push(application);

    const referral = createReferralRequest(USER_A, {
      contactId: contact.id,
      applicationId: application.id,
      jobTitle: "Principal Frontend Architect",
    });

    expect(referral.jobTitle).toBe("Principal Frontend Architect");
    expect(referral.company).toBe("NovaPay");
  });

  it("returns 404 for an unknown or foreign contact", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () => createReferralRequest(USER_A, { contactId: "contact-missing" }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );

    const foreignContact = createContact(USER_B);
    await expectHttpException(
      () => createReferralRequest(USER_A, { contactId: foreignContact.id }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });

  it("returns 404 when the linked application does not exist", async () => {
    expect.hasAssertions();
    const contact = createContact(USER_A);
    await expectHttpException(
      () =>
        createReferralRequest(USER_A, {
          contactId: contact.id,
          applicationId: "app-missing",
        }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });

  it("lists referrals newest first", async () => {
    const contact = createContact(USER_A);
    const first = createReferralRequest(USER_A, { contactId: contact.id });
    const second = createReferralRequest(USER_A, { contactId: contact.id });
    const third = createReferralRequest(USER_A, { contactId: contact.id });

    const listed = listReferrals(USER_A);
    expect(listed.map((item) => item.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
  });
});

describe("Networking CRM: referral transitions", () => {
  it("walks the legal happy path draft -> sent -> replied -> accepted", async () => {
    const referral = createReferralForContact(USER_A);

    const sent = transitionReferral(USER_A, {
      referralId: referral.id,
      status: "sent",
    });
    expect(sent.status).toBe("sent");
    expect(sent.sentAt).not.toBeNull();
    expect(sent.respondedAt).toBeNull();

    const replied = transitionReferral(USER_A, {
      referralId: referral.id,
      status: "replied",
    });
    expect(replied.status).toBe("replied");
    expect(replied.respondedAt).not.toBeNull();

    const accepted = transitionReferral(USER_A, {
      referralId: referral.id,
      status: "accepted",
    });
    expect(accepted.status).toBe("accepted");
    expect(accepted.respondedAt).not.toBeNull();
  });

  it("allows sent -> declined and replied -> declined short paths", async () => {
    const declinedFromSent = createReferralForContact(USER_A);
    transitionReferral(USER_A, {
      referralId: declinedFromSent.id,
      status: "sent",
    });
    const declined = transitionReferral(USER_A, {
      referralId: declinedFromSent.id,
      status: "declined",
    });
    expect(declined.status).toBe("declined");
    expect(declined.respondedAt).not.toBeNull();

    const declinedFromReplied = createReferralForContact(USER_A);
    transitionReferral(USER_A, {
      referralId: declinedFromReplied.id,
      status: "sent",
    });
    transitionReferral(USER_A, {
      referralId: declinedFromReplied.id,
      status: "replied",
    });
    expect(
      transitionReferral(USER_A, {
        referralId: declinedFromReplied.id,
        status: "declined",
      }).status,
    ).toBe("declined");
  });

  it("rejects every illegal transition with 400 error.invalidTransition", async () => {
    const illegalTransitions: Array<
      [
        source: "draft" | "sent" | "replied" | "accepted" | "declined",
        target: "draft" | "sent" | "replied" | "accepted" | "declined",
      ]
    > = [
      ["draft", "replied"],
      ["draft", "accepted"],
      ["draft", "declined"],
      ["draft", "draft"],
      ["sent", "draft"],
      ["sent", "sent"],
      ["replied", "draft"],
      ["replied", "sent"],
      ["replied", "replied"],
      ["accepted", "draft"],
      ["accepted", "sent"],
      ["accepted", "replied"],
      ["accepted", "accepted"],
      ["accepted", "declined"],
      ["declined", "draft"],
      ["declined", "sent"],
      ["declined", "replied"],
      ["declined", "accepted"],
      ["declined", "declined"],
    ];

    for (const [source, target] of illegalTransitions) {
      const referral = createReferralForContact(USER_A);
      // Drive the referral into the source state through legal transitions.
      if (
        source === "sent" ||
        source === "replied" ||
        source === "accepted" ||
        source === "declined"
      ) {
        transitionReferral(USER_A, {
          referralId: referral.id,
          status: "sent",
        });
      }
      if (
        source === "replied" ||
        source === "accepted" ||
        source === "declined"
      ) {
        transitionReferral(USER_A, {
          referralId: referral.id,
          status: "replied",
        });
      }
      if (source === "accepted") {
        transitionReferral(USER_A, {
          referralId: referral.id,
          status: "accepted",
        });
      }
      if (source === "declined") {
        transitionReferral(USER_A, {
          referralId: referral.id,
          status: "declined",
        });
      }

      await expectHttpException(
        () =>
          transitionReferral(USER_A, {
            referralId: referral.id,
            status: target,
          }),
        HttpStatusCode.BAD_REQUEST,
        "error.invalidTransition",
      );

      // The failed transition must not mutate the referral state.
      const stored = listReferrals(USER_A).find(
        (item) => item.id === referral.id,
      );
      expect(stored?.status).toBe(source);
    }
  });

  it("returns 404 for an unknown referral id", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () =>
        transitionReferral(USER_A, {
          referralId: "ref-missing",
          status: "sent",
        }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });
});

describe("Networking CRM: outreach drafts (deterministic first, consent-gated AI)", () => {
  it("produces a deterministic locale-aware draft with aiRefined false when AI consent is revoked", async () => {
    await updateCandidateConsent(USER_A, { aiAnalysisConsent: false });
    seedVerifiedClaim(USER_A);
    const referral = createReferralForContact(USER_A);

    const result = await generateOutreachDraft(USER_A, {
      referralId: referral.id,
      language: "en",
      tone: "warm",
    });

    expect(result.aiRefined).toBe(false);
    expect(result.draft).toContain("Senior Full-Stack Engineer");
    expect(result.draft).toContain("Acme Cloud Systems");
    // The verified seed experience claim is used as the highlight.
    expect(result.draft).toContain("CloudScale Technologies");
    expect(referral.outreachDraft).toBe(result.draft);
  });

  it("renders Arabic and Spanish deterministic drafts", async () => {
    await updateCandidateConsent(USER_A, { aiAnalysisConsent: false });
    const referral = createReferralForContact(USER_A);

    const arabic = await generateOutreachDraft(USER_A, {
      referralId: referral.id,
      language: "ar",
      tone: "warm",
    });
    expect(arabic.aiRefined).toBe(false);
    expect(/[\u0600-\u06FF]/.test(arabic.draft)).toBe(true);
    expect(arabic.draft).toContain("Acme Cloud Systems");

    const spanish = await generateOutreachDraft(USER_A, {
      referralId: referral.id,
      language: "es",
      tone: "warm",
    });
    expect(spanish.aiRefined).toBe(false);
    expect(/[\u00C0-\u024F]/.test(spanish.draft)).toBe(true);
    expect(spanish.draft).toContain("Acme Cloud Systems");
  });

  it("varies the deterministic opener by tone", async () => {
    await updateCandidateConsent(USER_A, { aiAnalysisConsent: false });
    const warm = createReferralForContact(USER_A);
    const formal = createReferralForContact(USER_A);
    const direct = createReferralForContact(USER_A);

    const warmDraft = await generateOutreachDraft(USER_A, {
      referralId: warm.id,
      language: "en",
      tone: "warm",
    });
    const formalDraft = await generateOutreachDraft(USER_A, {
      referralId: formal.id,
      language: "en",
      tone: "formal",
    });
    const directDraft = await generateOutreachDraft(USER_A, {
      referralId: direct.id,
      language: "en",
      tone: "direct",
    });

    expect(warmDraft.draft).toMatch(
      /^Hi Jamie Rivera, I hope you are doing well\./,
    );
    expect(formalDraft.draft).toMatch(/^Dear Jamie Rivera,/);
    expect(directDraft.draft).toMatch(/^Hi Jamie Rivera, I came across/);
  });

  it("stays deterministic and never throws when the AI provider hook is unavailable", async () => {
    // Default consent has aiAnalysisConsent true. The provider hook is
    // best-effort: unavailable/failed AI falls back to the deterministic draft.
    seedVerifiedClaim(USER_A);
    const referral = createReferralForContact(USER_A);

    const result = await generateOutreachDraft(USER_A, {
      referralId: referral.id,
      language: "en",
      tone: "direct",
    });

    expect(result.draft.length).toBeGreaterThan(0);
    expect(result.draft).toContain("Senior Full-Stack Engineer");
    expect(referral.outreachDraft).toBe(result.draft);
  });

  it("returns 404 for an unknown referral", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () => generateOutreachDraft(USER_A, { referralId: "ref-missing" }),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });
});

describe("Networking CRM: vouch matches", () => {
  it("returns verified claims whose organization matches the contact company", async () => {
    const contact = upsertContact(USER_A, {
      name: "Casey Cloudscale",
      company: "cloudscale TECHNOLOGIES",
      relationship: "connection",
    });

    const matches = findVouchMatches(USER_A, contact.id);

    expect(matches.length).toBeGreaterThanOrEqual(1);
    const seniorClaim = matches.find(
      (match) => match.claimTitle === "Senior Software Engineer",
    );
    expect(seniorClaim).toBeDefined();
    expect(seniorClaim?.organization).toBe("CloudScale Technologies");
    expect(seniorClaim?.matchReason).toBe("Vouched at cloudscale TECHNOLOGIES");
    // Only verified claims are surfaced (the pending AWS certification at a
    // different organization never matches).
    expect(
      matches.every(
        (match) =>
          match.claimTitle !== "AWS Certified Solutions Architect – Associate",
      ),
    ).toBe(true);
  });

  it("returns no matches for an unrelated company or a company-less contact", async () => {
    const unrelated = upsertContact(USER_A, {
      name: "Unrelated Person",
      company: "Sunset Ventures",
      relationship: "connection",
    });
    expect(findVouchMatches(USER_A, unrelated.id)).toEqual([]);

    const noCompany = upsertContact(USER_A, {
      name: "No Company Person",
      relationship: "connection",
    });
    expect(findVouchMatches(USER_A, noCompany.id)).toEqual([]);
  });

  it("returns 404 for an unknown contact id", async () => {
    expect.hasAssertions();
    await expectHttpException(
      () => findVouchMatches(USER_A, "contact-missing"),
      HttpStatusCode.NOT_FOUND,
      "error.notFound",
    );
  });
});

describe("Notifications: push devices and preferences", () => {
  const TOKEN_A = "ExponentPushToken[first-token-000000000000000]";
  const TOKEN_B = "ExponentPushToken[second-token-0000000000000]";

  it("registers a push device with defaults", async () => {
    const device = registerPushDevice(USER_A, { expoToken: TOKEN_A });

    expect(device.id).toMatch(/^dev-/);
    expect(device.userId).toBe(USER_A);
    expect(device.expoToken).toBe(TOKEN_A);
    expect(device.platform).toBe("mobile");
    expect(device.lastSeenAt).not.toBeNull();
    expect(getUserStore(USER_A).pushDevices).toHaveLength(1);
  });

  it("dedupes by expo token and refreshes platform and lastSeenAt on re-registration", async () => {
    const first = registerPushDevice(USER_A, { expoToken: TOKEN_A });
    await new Promise((resolve) => setTimeout(resolve, 5));

    const second = registerPushDevice(USER_A, {
      expoToken: TOKEN_A,
      platform: "ios",
    });

    expect(second.id).toBe(first.id);
    expect(second.platform).toBe("ios");
    expect(second.lastSeenAt >= first.lastSeenAt).toBe(true);
    expect(getUserStore(USER_A).pushDevices).toHaveLength(1);

    const third = registerPushDevice(USER_A, { expoToken: TOKEN_B });

    // Anti-hijack: a globally-unique token already owned by another account
    // must be rejected, not silently reassigned (victim keeps their device).
    await expectHttpException(
      () => registerPushDevice(USER_B, { expoToken: TOKEN_A }),
      HttpStatusCode.CONFLICT,
      "error.tokenAlreadyRegistered",
    );
    // USER_A keeps both of its own tokens (A + B); USER_B got nothing.
    expect(getUserStore(USER_A).pushDevices.map((d) => d.userId)).toEqual([
      USER_A,
      USER_A,
    ]);
    expect(getUserStore(USER_B).pushDevices).toHaveLength(0);
    expect(third.id).not.toBe(first.id);
    expect(getUserStore(USER_A).pushDevices).toHaveLength(2);
  });

  it("returns the default notification state per user", async () => {
    const state = getNotificationState(USER_A);

    expect(state.userId).toBe(USER_A);
    expect(state.digestEnabled).toBe(true);
    expect(state.pushEnabled).toBe(true);
    expect(state.quietHoursStart).toBe("22:00");
    expect(state.quietHoursEnd).toBe("07:00");
    expect(state.lastDigestSentAt).toBeNull();
  });

  it("merges notification preference patches without touching other fields", async () => {
    updateNotificationPreferences(USER_A, { digestEnabled: false });

    let state = getNotificationState(USER_A);
    expect(state.digestEnabled).toBe(false);
    expect(state.pushEnabled).toBe(true);
    expect(state.quietHoursStart).toBe("22:00");
    expect(state.quietHoursEnd).toBe("07:00");

    updateNotificationPreferences(USER_A, {
      quietHoursStart: "23:30",
      quietHoursEnd: "06:15",
    });

    state = getNotificationState(USER_A);
    expect(state.digestEnabled).toBe(false);
    expect(state.quietHoursStart).toBe("23:30");
    expect(state.quietHoursEnd).toBe("06:15");
    expect(state.lastDigestSentAt).toBeNull();
  });
});
