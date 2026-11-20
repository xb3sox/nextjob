import { beforeEach, describe, expect, it } from "vitest";

import { conversationalUpdatePayloadSchema } from "../../../schema/nextjob";
import { proposeConversationalCareerUpdate } from "../career-service";
import { getUserStore, resetStoreForTesting } from "../store";

const USER = "conversational-user";

/** A workspace with one current job at a known employer, and nothing else. */
const withCurrentEmployer = (organization: string | null) => {
  const store = getUserStore(USER);
  store.claims.length = 0;
  store.claims.push({
    id: "current-role",
    userId: USER,
    profileId: store.profile.id,
    evidenceId: null,
    category: "experience",
    title: "Engineer",
    organization,
    location: null,
    startDate: "2022-01",
    endDate: null,
    isCurrent: true,
    description: "",
    skills: [],
    metrics: [],
    verificationStatus: "verified",
    confidence: 1,
    conflictWithClaimId: null,
    conflictDetails: null,
    updatedAt: new Date().toISOString(),
  });
};

const propose = (message: string) =>
  proposeConversationalCareerUpdate(USER, { message }).proposedClaim;

beforeEach(() => {
  resetStoreForTesting();
});

describe("conversational career proposals", () => {
  it("never invents an issuer for a certification", () => {
    withCurrentEmployer("Acme");
    expect(propose("I earned the CKA certification")).toMatchObject({
      category: "certification",
      title: "CKA certification",
      organization: null,
      verificationStatus: "pending_review",
    });
  });

  it.each([
    "I earned the AWS Solutions Architect certification",
    "Promoted to Kubernetes Platform Lead at Acme",
  ])("claims no skill that was only named, in %j", (message) => {
    withCurrentEmployer("Acme");
    expect(propose(message).skills).toEqual([]);
  });

  it("claims the skills listed as learned", () => {
    withCurrentEmployer("Acme");
    expect(propose("I learned Rust and Go").skills).toEqual(["Rust", "Go"]);
  });

  it("stores the message with contact details removed", () => {
    withCurrentEmployer("Acme");
    const claim = propose("Promoted to Lead. Reach me on +34 612 345 678");
    expect(claim.description).not.toContain("612");
    expect(getUserStore(USER).evidence[0]?.title).not.toContain("612");
  });

  it("places a promotion at the current employer when none is named", () => {
    withCurrentEmployer("Acme");
    expect(propose("Promoted to Staff Engineer")).toMatchObject({
      category: "experience",
      title: "Staff Engineer",
      organization: "Acme",
    });
  });

  it("leaves the employer empty when there is no current one", () => {
    withCurrentEmployer(null);
    expect(propose("تمت ترقيتي إلى مدير منتج")).toMatchObject({
      title: "مدير منتج",
      organization: null,
    });
  });

  it("keeps the candidate's words as the title when nothing is recognized", () => {
    withCurrentEmployer("Acme");
    const claim = propose("Started mentoring two junior developers");
    expect(claim.title).toBe("Started mentoring two junior developers");
    expect(claim.organization).toBeNull();
  });

  it("records the message itself as the evidence title, with no English prefix", () => {
    withCurrentEmployer("Acme");
    propose("Aprendí Rust y Go");
    const evidence = getUserStore(USER).evidence[0];
    expect(evidence?.title).toBe("Aprendí Rust y Go");
  });

  it("refuses an empty or oversized message", () => {
    expect(
      conversationalUpdatePayloadSchema.safeParse({ message: "  hi  " })
        .success,
    ).toBe(false);
    expect(
      conversationalUpdatePayloadSchema.safeParse({ message: "x".repeat(2001) })
        .success,
    ).toBe(false);
  });
});
