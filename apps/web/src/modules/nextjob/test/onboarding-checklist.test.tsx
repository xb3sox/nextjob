// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOnboardingProgress } from "~/lib/nextjob/onboarding";

import { OnboardingChecklist } from "../onboarding-checklist";

import type { Root } from "react-dom/client";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@workspace/analytics-web", () => ({
  track: vi.fn<(event: string) => void>(),
}));
vi.mock("@workspace/ui-web/blur-fade", () => ({
  BlurFade: ({ children }: { children: unknown }) => children,
}));
vi.mock("~/modules/common/turbo-link", () => ({
  TurboLink: ({ children }: { children: unknown }) => children,
}));

const today = (overrides: {
  pending?: number;
  documents?: number;
  applications?: number;
  targetRoles?: string[];
}) => ({
  metrics: { claimsNeedingVerificationCount: overrides.pending ?? 0 },
  documents: Array.from({ length: overrides.documents ?? 0 }, () => ({})),
  applications: Array.from({ length: overrides.applications ?? 0 }, () => ({})),
  preferences: { targetRoles: overrides.targetRoles ?? [] },
});

const career = (evidence: number, verified: number) => ({
  evidence: Array.from({ length: evidence }, () => ({})),
  claims: Array.from({ length: verified }, () => ({
    verificationStatus: "verified",
  })),
});

describe("getOnboardingProgress", () => {
  it("is all false for a new workspace", () => {
    expect(getOnboardingProgress(today({}), career(0, 0))).toEqual({
      import: false,
      review: false,
      preferences: false,
      application: false,
    });
  });

  it("reads each step from the server payloads", () => {
    expect(
      getOnboardingProgress(
        today({ applications: 1, targetRoles: ["Engineer"] }),
        career(2, 1),
      ),
    ).toEqual({
      import: true,
      review: true,
      preferences: true,
      application: true,
    });
  });

  it("keeps review open while claims wait for verification", () => {
    expect(
      getOnboardingProgress(today({ pending: 1 }), career(1, 1)).review,
    ).toBe(false);
  });
});

describe("OnboardingChecklist", () => {
  let container: HTMLDivElement;
  let root: Root;
  const fetchSpy = vi.fn<typeof fetch>();

  beforeEach(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal("fetch", fetchSpy);
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    fetchSpy.mockReset();
  });

  it("renders the steps from props without fetching", () => {
    act(() => {
      root.render(
        createElement(OnboardingChecklist, {
          progress: {
            import: true,
            review: false,
            preferences: false,
            application: false,
          },
        }),
      );
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
      "nextjob.onboarding.checklist.importHistory",
    );
    expect(container.querySelectorAll("li")).toHaveLength(4);
  });

  it("stays hidden once the user dismissed it", () => {
    window.localStorage.setItem("nextjob:onboarding-dismissed", "1");
    act(() => {
      root.render(
        createElement(OnboardingChecklist, {
          progress: {
            import: false,
            review: false,
            preferences: false,
            application: false,
          },
        }),
      );
    });

    expect(container.querySelector("li")).toBeNull();
  });
});
