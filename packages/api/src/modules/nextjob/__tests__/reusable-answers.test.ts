import { beforeEach, describe, expect, it } from "vitest";

import {
  REUSABLE_ANSWER_LIMITS,
  upsertReusableAnswerPayloadSchema,
} from "../../../schema/nextjob";
import {
  answerAutoFillMode,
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

  it("reports how autofill may use each answer", () => {
    upsertReusableAnswer(
      OWNER,
      answer({
        questionCategory: "Relocation",
        questionPattern: "Are you open to moving?",
        verifiedAnswer: "Yes, within the EU.",
      }),
    );
    upsertReusableAnswer(OWNER, answer());
    upsertReusableAnswer(
      OWNER,
      answer({
        questionCategory: "Relocation notes",
        isApprovedForReuse: false,
      }),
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
        item.autoFillMode,
      ]),
    );
    expect(byCategory).toEqual({
      Relocation: "automatic",
      // High-impact: suggested for the candidate to confirm.
      "Notice Period": "confirm",
      "Relocation notes": "never",
      "Disability Status": "never",
    });
    // The mode is computed for responses and never stored.
    expect(
      getUserStore(OWNER).reusableAnswers.some(
        (item) => "autoFillMode" in item,
      ),
    ).toBe(false);
  });

  it.each([
    ["Optional self-identification", "Please tell us how you identify."],
    ["EEO survey", "Voluntary information"],
    ["Pronouns", "What are your pronouns?"],
    ["Veteran status", "Have you served?"],
    ["Religious holidays", "Which do you observe?"],
    ["Date of birth", "When were you born?"],
    ["Workplace accommodation", "Do you need any?"],
    ["Background", "Do you have a criminal conviction?"],
  ])(
    "never fills %j automatically, however it is worded",
    (questionCategory, questionPattern) => {
      expect(
        answerAutoFillMode({
          isApprovedForReuse: true,
          questionCategory,
          questionPattern,
        }),
      ).not.toBe("automatic");
    },
  );

  it("agrees with the policy used for the extension bundle", () => {
    const gender = {
      isApprovedForReuse: true,
      questionCategory: "Gender",
      questionPattern: "What is your gender?",
    };
    expect(answerAutoFillMode(gender)).toBe("never");
    expect(isAnswerAutoFillEligible(gender)).toBe(false);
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
