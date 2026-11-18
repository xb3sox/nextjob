import { beforeEach, describe, expect, it } from "vitest";

import {
  REUSABLE_ANSWER_LIMITS,
  upsertReusableAnswerPayloadSchema,
} from "../../../schema/nextjob";
import {
  deleteReusableAnswer,
  getCareerWorkspace,
  isAnswerAutoFillEligible,
  upsertReusableAnswer,
} from "../career-service";
import { getUserStore, resetStoreForTesting } from "../store";

const OWNER = "answers-owner";
const OTHER = "answers-other";

const answer = (overrides: Record<string, unknown> = {}) =>
  upsertReusableAnswerPayloadSchema.parse({
    questionCategory: "Notice Period",
    questionPattern: "When could you start?",
    verifiedAnswer: "Four weeks after an accepted offer.",
    ...overrides,
  });

describe("reusable answers", () => {
  beforeEach(() => {
    resetStoreForTesting();
    getUserStore(OWNER).reusableAnswers = [];
    getUserStore(OTHER).reusableAnswers = [];
  });

  it("creates, edits and deletes the candidate's own answer", () => {
    const created = upsertReusableAnswer(OWNER, answer());
    expect(getUserStore(OWNER).reusableAnswers).toHaveLength(1);

    upsertReusableAnswer(
      OWNER,
      answer({ id: created.id, verifiedAnswer: "Two weeks." }),
    );
    expect(getUserStore(OWNER).reusableAnswers[0]?.verifiedAnswer).toBe(
      "Two weeks.",
    );

    expect(deleteReusableAnswer(OWNER, created.id)).toEqual({
      deletedId: created.id,
    });
    expect(getUserStore(OWNER).reusableAnswers).toHaveLength(0);
  });

  it("does not find another candidate's answer", () => {
    const created = upsertReusableAnswer(OWNER, answer());
    expect(() => deleteReusableAnswer(OTHER, created.id)).toThrow(/not found/i);
    expect(getUserStore(OWNER).reusableAnswers).toHaveLength(1);
  });

  it("reports a missing answer as not found", () => {
    expect(() => deleteReusableAnswer(OWNER, "ans-missing")).toThrow(
      /not found/i,
    );
  });

  it("marks only approved, non-sensitive answers as auto-fill eligible", () => {
    upsertReusableAnswer(OWNER, answer());
    upsertReusableAnswer(
      OWNER,
      answer({ questionCategory: "Salary Notes", isApprovedForReuse: false }),
    );
    upsertReusableAnswer(
      OWNER,
      answer({
        questionCategory: "Disability Status",
        questionPattern: "Do you have a disability?",
        verifiedAnswer: "I prefer not to say.",
      }),
    );

    const byCategory = Object.fromEntries(
      getCareerWorkspace(OWNER).reusableAnswers.map((item) => [
        item.questionCategory,
        item.autoFillEligible,
      ]),
    );
    expect(byCategory).toEqual({
      "Disability Status": false,
      "Salary Notes": false,
      "Notice Period": true,
    });
    // The flag is computed for responses and never stored.
    expect(
      getUserStore(OWNER).reusableAnswers.some(
        (item) => "autoFillEligible" in item,
      ),
    ).toBe(false);
  });

  it("agrees with the policy used for the extension bundle", () => {
    expect(
      isAnswerAutoFillEligible({
        isApprovedForReuse: true,
        questionCategory: "Gender",
        questionPattern: "What is your gender?",
      }),
    ).toBe(false);
  });

  it("bounds and trims the answer fields", () => {
    expect(
      upsertReusableAnswerPayloadSchema.safeParse({
        questionCategory: "x".repeat(
          REUSABLE_ANSWER_LIMITS.questionCategory + 1,
        ),
        questionPattern: "q",
        verifiedAnswer: "a",
      }).success,
    ).toBe(false);
    expect(
      upsertReusableAnswerPayloadSchema.safeParse({
        questionCategory: "   ",
        questionPattern: "q",
        verifiedAnswer: "a",
      }).success,
    ).toBe(false);
    expect(
      upsertReusableAnswerPayloadSchema.parse({
        questionCategory: "  Notice Period  ",
        questionPattern: "q",
        verifiedAnswer: "a",
      }).questionCategory,
    ).toBe("Notice Period");
  });
});
