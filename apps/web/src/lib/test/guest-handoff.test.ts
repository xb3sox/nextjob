import { describe, expect, it } from "vitest";

import {
  GUEST_HANDOFF_KEY,
  GUEST_HANDOFF_TTL_MS,
  clearGuestHandoff,
  deriveGuestJobTitle,
  guestJobCaptureUrl,
  isGuestHandoffForAccount,
  markGuestHandoffCvImported,
  readGuestHandoff,
  saveGuestHandoff,
} from "../guest-handoff";

import type { HandoffStorage } from "../guest-handoff";

const createStorage = (): HandoffStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
};

const FIRST_JOB = {
  jobDescription:
    "Staff Platform Engineer\nOwn the deployment platform for 40 product teams. Kubernetes, Terraform, Go.",
  resumeText:
    "Platform engineer. Cut deployment rollbacks 38% by moving staging migrations to AWS.",
};

const SECOND_JOB = {
  jobDescription:
    "Data Visualisation Designer\nDesign accessible charts for a public health dashboard. D3, Figma, WCAG.",
  resumeText:
    "Designer. Rebuilt the county vaccination dashboard charts to meet WCAG 2.1 AA.",
};

const NOW = Date.UTC(2026, 11, 7, 12);

describe("guest handoff", () => {
  it("restores exactly the last previewed job and CV together", () => {
    const storage = createStorage();
    saveGuestHandoff(storage, FIRST_JOB, NOW);
    saveGuestHandoff(storage, SECOND_JOB, NOW + 1000);

    const draft = readGuestHandoff(storage, NOW + 2000);

    expect(draft?.jobDescription).toBe(SECOND_JOB.jobDescription);
    expect(draft?.resumeText).toBe(SECOND_JOB.resumeText);
    expect(draft?.cvImportedAt).toBeNull();
  });

  it("offers nothing after decline or once cleared", () => {
    const storage = createStorage();
    expect(readGuestHandoff(storage, NOW)).toBeNull();

    saveGuestHandoff(storage, FIRST_JOB, NOW);
    clearGuestHandoff(storage);

    expect(readGuestHandoff(storage, NOW)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("drops a draft older than 24 hours and removes it from storage", () => {
    const storage = createStorage();
    saveGuestHandoff(storage, FIRST_JOB, NOW);

    expect(readGuestHandoff(storage, NOW + GUEST_HANDOFF_TTL_MS - 1)).not.toBe(
      null,
    );
    expect(readGuestHandoff(storage, NOW + GUEST_HANDOFF_TTL_MS)).toBeNull();
    expect(storage.data.has(GUEST_HANDOFF_KEY)).toBe(false);
  });

  it("drops a tampered or future-dated draft", () => {
    const storage = createStorage();
    storage.setItem(GUEST_HANDOFF_KEY, "{not json");
    expect(readGuestHandoff(storage, NOW)).toBeNull();
    expect(storage.data.size).toBe(0);

    saveGuestHandoff(storage, FIRST_JOB, NOW + 60 * 60 * 1000);
    expect(readGuestHandoff(storage, NOW)).toBeNull();
  });

  it("remembers that the CV was imported so a retry only saves the job", () => {
    const storage = createStorage();
    saveGuestHandoff(storage, FIRST_JOB, NOW);
    const draft = readGuestHandoff(storage, NOW);

    markGuestHandoffCvImported(storage, draft?.id ?? "", NOW + 10);

    const retried = readGuestHandoff(storage, NOW + 20);
    expect(retried?.cvImportedAt).toBe(NOW + 10);
    expect(retried?.createdAt).toBe(NOW);
  });

  it("does not mark a newer draft that replaced the one being imported", () => {
    const storage = createStorage();
    saveGuestHandoff(storage, FIRST_JOB, NOW);
    const first = readGuestHandoff(storage, NOW);
    saveGuestHandoff(storage, SECOND_JOB, NOW + 5);

    markGuestHandoffCvImported(storage, first?.id ?? "", NOW + 10);

    expect(readGuestHandoff(storage, NOW + 20)?.cvImportedAt).toBeNull();
  });

  it("survives unavailable storage", () => {
    const throwing: HandoffStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => saveGuestHandoff(throwing, FIRST_JOB, NOW)).not.toThrow();
    expect(readGuestHandoff(throwing, NOW)).toBeNull();
    expect(() => clearGuestHandoff(throwing)).not.toThrow();
  });
});

describe("isGuestHandoffForAccount", () => {
  const storage = createStorage();
  saveGuestHandoff(storage, FIRST_JOB, NOW);
  const draft = readGuestHandoff(storage, NOW);

  it("offers the draft to the account signed up after the preview", () => {
    expect(draft).not.toBeNull();
    if (!draft) return;
    expect(isGuestHandoffForAccount(draft, NOW + 5 * 60 * 1000)).toBe(true);
  });

  it("never offers it to an older account on a shared browser", () => {
    if (!draft) return;
    expect(isGuestHandoffForAccount(draft, NOW - 24 * 60 * 60 * 1000)).toBe(
      false,
    );
  });

  it("tolerates a few minutes of client clock skew", () => {
    if (!draft) return;
    expect(isGuestHandoffForAccount(draft, NOW - 60 * 1000)).toBe(true);
  });
});

describe("deriveGuestJobTitle", () => {
  it("uses the first non-empty line of the pasted post", () => {
    expect(deriveGuestJobTitle("\n  Staff Platform Engineer  \nBody")).toBe(
      "Staff Platform Engineer",
    );
  });

  it("shortens a long first line and rejects a too-short one", () => {
    expect(deriveGuestJobTitle(`${"a".repeat(200)}\nBody`)).toHaveLength(120);
    expect(deriveGuestJobTitle("QA\nBody")).toBeNull();
  });
});

describe("guestJobCaptureUrl", () => {
  it("is stable per job so retries never duplicate the role", async () => {
    const origin = "https://nextjob.example";
    const first = await guestJobCaptureUrl(origin, FIRST_JOB.jobDescription);
    const again = await guestJobCaptureUrl(origin, FIRST_JOB.jobDescription);
    const second = await guestJobCaptureUrl(origin, SECOND_JOB.jobDescription);

    expect(first).toBe(again);
    expect(first).not.toBe(second);
  });

  it("never carries the pasted text", async () => {
    const url = await guestJobCaptureUrl(
      "https://nextjob.example",
      FIRST_JOB.jobDescription,
    );
    expect(url).toMatch(
      /^https:\/\/nextjob\.example\/preview#job-[0-9a-f]{32}$/,
    );
    expect(url).not.toContain("Platform");
  });
});
