// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";

import { createAshbyConnector, createMockAshbyHtml } from "./ashby";
import { createIndeedConnector, createMockIndeedHtml } from "./indeed";
import { createLeverConnector, createMockLeverHtml } from "./lever";
import { createLinkedinConnector, createMockLinkedinHtml } from "./linkedin";
import { createMockWorkdayHtml, createWorkdayConnector } from "./workday";

import type { AtsConnectorInstance } from "./base-connector";

/** Custom questions as ATS pages render them: opaque names, real labels. */
const CUSTOM_QUESTIONS = `
  <div><label for="q-notice">Notice Period</label>
    <input type="text" id="q-notice" name="answers[0][value]" /></div>
  <div><label for="q-reloc-notes">Relocation notes</label>
    <textarea id="q-reloc-notes" name="relocation_notes"></textarea></div>
`;

const CONNECTORS: readonly [
  string,
  () => string,
  () => AtsConnectorInstance,
][] = [
  [
    "Ashby",
    createMockAshbyHtml,
    () => createAshbyConnector({ allowDuplicates: true }),
  ],
  [
    "Indeed",
    createMockIndeedHtml,
    () => createIndeedConnector({ allowDuplicates: true }),
  ],
  [
    "Lever",
    createMockLeverHtml,
    () => createLeverConnector({ allowDuplicates: true }),
  ],
  [
    "LinkedIn",
    createMockLinkedinHtml,
    () => createLinkedinConnector({ allowDuplicates: true }),
  ],
  [
    "Workday",
    createMockWorkdayHtml,
    () => createWorkdayConnector({ allowDuplicates: true }),
  ],
];

describe.each(CONNECTORS)(
  "%s connector and reusable answers",
  (_platform, mockHtml, createConnector) => {
    beforeAll(() => {
      // jsdom lacks CSS.escape, which label lookup uses.
      if (typeof globalThis.CSS?.escape !== "function") {
        Object.defineProperty(globalThis, "CSS", {
          value: { escape: (value: string) => value },
          configurable: true,
        });
      }
    });

    it("fills a custom question by its label and leaves look-alike fields empty", async () => {
      document.body.innerHTML = mockHtml();
      const form = document.querySelector("form");
      expect(form).not.toBeNull();
      form?.insertAdjacentHTML("beforeend", CUSTOM_QUESTIONS);

      await createConnector().fill(document, {
        jobId: "job-1",
        idempotencyKey: "key-1",
        profile: {
          firstName: "Ada",
          lastName: "Lovelace",
          fullName: "Ada Lovelace",
          email: "ada@example.org",
          phone: "",
          customAnswers: {
            "notice period": "Four weeks.",
            relocation: "Yes, within the EU.",
          },
        },
      });

      expect(document.querySelector<HTMLInputElement>("#q-notice")?.value).toBe(
        "Four weeks.",
      );
      expect(
        document.querySelector<HTMLTextAreaElement>("#q-reloc-notes")?.value,
      ).toBe("");
    });
  },
);
