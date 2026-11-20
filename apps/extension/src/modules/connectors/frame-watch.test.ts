// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { detectPlatform } from "./detector";
import {
  isDescendantWindow,
  isFinalStepSubmit,
  panelMountDecision,
  panelOwnershipMessage,
  readPanelOwnership,
  reportablePageUrl,
  waitForForm,
  waitForFormGone,
  watchApplicationSteps,
} from "./frame-watch";
import { createLinkedinConnector, detectLinkedinForm } from "./linkedin";
import { createWorkdayConnector, detectWorkdayForm } from "./workday";

import type { CandidateProfile, SubmissionRecord } from "./types";

// Submission history lives in extension storage; keep it in memory here.
vi.mock("./submission-store", () => {
  const records = new Map<string, SubmissionRecord[]>();
  return {
    getSubmissionRecords: async (key: string) => [...(records.get(key) ?? [])],
    saveSubmissionRecords: async (key: string, next: SubmissionRecord[]) => {
      records.set(key, next);
    },
    clearSubmissionRecords: async (key: string) => {
      records.delete(key);
    },
  };
});

beforeAll(() => {
  // jsdom lacks CSS.escape, which label lookup uses.
  if (typeof globalThis.CSS?.escape !== "function") {
    Object.defineProperty(globalThis, "CSS", {
      value: { escape: (value: string) => value },
      configurable: true,
    });
  }
});

const PROFILE: CandidateProfile = {
  firstName: "Ada",
  lastName: "Lovelace",
  fullName: "Ada Lovelace",
  email: "ada@example.org",
  phone: "+44 20 7946 0000",
};

/** Workday renders each step inside the same application form. */
const WORKDAY_STEP_1 = `
  <div data-automation-id="legalNameSection_firstName"><label>First Name</label>
    <input type="text" name="firstName" required /></div>
  <div data-automation-id="legalNameSection_lastName"><label>Last Name</label>
    <input type="text" name="lastName" required /></div>`;
const WORKDAY_STEP_2 = `
  <div data-automation-id="contactInfoSection_email"><label>Email Address</label>
    <input type="email" name="email" required /></div>
  <div data-automation-id="legalNameSection_lastName"><label>Last Name</label>
    <input type="text" name="lastName" value="Byron" /></div>`;

const renderWorkday = (step: string) => {
  document.body.innerHTML = `
    <div data-automation-id="workday-application">
      <form data-automation-id="applyForm">${step}</form>
    </div>`;
};

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`);

/** Lets the observer's batched check run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

const payload = {
  jobId: "/job/123",
  idempotencyKey: "ext-1",
  profile: PROFILE,
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("panelMountDecision", () => {
  it("shows the panel wherever a form is", () => {
    expect(
      panelMountDecision({
        isTopFrame: false,
        platform: "generic",
        hasForm: true,
      }),
    ).toBe("mount");
  });

  it("keeps the top frame of a known ATS as it was, and skips other pages", () => {
    expect(
      panelMountDecision({
        isTopFrame: true,
        platform: "workday",
        hasForm: false,
      }),
    ).toBe("mount");
    expect(
      panelMountDecision({
        isTopFrame: true,
        platform: "generic",
        hasForm: false,
      }),
    ).toBe("skip");
  });

  it("makes an empty frame wait, since Easy Apply iframes start empty", () => {
    expect(
      panelMountDecision({
        isTopFrame: false,
        platform: "generic",
        hasForm: false,
      }),
    ).toBe("wait");
  });
});

describe("Workday steps", () => {
  it("fills the next step when it renders, without changing typed values", async () => {
    renderWorkday(WORKDAY_STEP_1);
    const connector = createWorkdayConnector({ allowDuplicates: true });
    const first = await connector.fill(document, payload);
    expect(first.filledFieldCount).toBe(2);
    expect(field("firstName")?.value).toBe("Ada");

    const steps: HTMLFormElement[] = [];
    const stop = watchApplicationSteps(
      document,
      () => {
        const form = detectWorkdayForm(document).formElement;
        return form ? [form] : [];
      },
      (form) => steps.push(form),
    );

    // Step 2 replaces step 1 inside the same form.
    const form = detectWorkdayForm(document).formElement;
    if (!form) throw new Error("form missing");
    form.innerHTML = WORKDAY_STEP_2;
    await settle();
    stop();

    expect(steps).toHaveLength(1);
    const next = await connector.fill(steps[0] as HTMLFormElement, payload, {
      isContinuation: true,
    });
    expect(next.filledFieldCount).toBe(1);
    expect(field("email")?.value).toBe("ada@example.org");
    // Already filled on this step: left as it is.
    expect(field("lastName")?.value).toBe("Byron");
  });

  it("does not report the step that was just filled", async () => {
    renderWorkday(WORKDAY_STEP_1);
    const onStep = vi.fn<(form: HTMLFormElement) => void>();
    const stop = watchApplicationSteps(
      document,
      () => {
        const form = detectWorkdayForm(document).formElement;
        return form ? [form] : [];
      },
      onStep,
    );
    // An unrelated change elsewhere on the page.
    document.body.append(document.createElement("div"));
    await settle();
    stop();
    expect(onStep).not.toHaveBeenCalled();
  });

  it("a continuation fill is not blocked as a duplicate of its own application", async () => {
    renderWorkday(WORKDAY_STEP_2);
    const connector = createWorkdayConnector({
      storageKey: "test.workday.dup",
    });
    await connector.recordSubmission(payload.jobId, payload.idempotencyKey);
    const blocked = await connector.fill(document, payload);
    expect(blocked.isDuplicate).toBe(true);
    const continued = await connector.fill(document, payload, {
      isContinuation: true,
    });
    expect(continued.isDuplicate).toBe(false);
    expect(continued.filledFieldCount).toBe(1);
    await connector.clearHistory();
  });
});

describe("LinkedIn Easy Apply in a frame", () => {
  const MODAL = `
    <div class="jobs-easy-apply-modal" data-test-modal="">
      <form><label for="li-email">Email address</label>
        <input type="email" id="li-email" name="email" required />
        <button type="submit">Next</button></form>
    </div>`;

  it("waits for the modal and recognises it without a LinkedIn address", async () => {
    // jsdom's address is localhost: like an about:blank frame, nothing in it
    // says LinkedIn.
    expect(detectPlatform(document)).toBe("generic");
    const found = waitForForm(
      document,
      () => detectLinkedinForm(document).formElement,
      1000,
    );
    setTimeout(() => {
      document.body.innerHTML = MODAL;
    }, 10);
    const form = await found;
    expect(form).not.toBeNull();
    expect(detectPlatform(document)).toBe("linkedin");

    const result = await createLinkedinConnector({
      allowDuplicates: true,
    }).fill(document, payload);
    expect(result.filledFieldCount).toBe(1);
    expect(field("email")?.value).toBe("ada@example.org");
  });

  it("gives up after the wait", async () => {
    const form = await waitForForm(
      document,
      () => detectLinkedinForm(document).formElement,
      20,
    );
    expect(form).toBeNull();
  });
});

describe("reportablePageUrl", () => {
  it("reports the top page for a form in an about:blank frame", () => {
    expect(
      reportablePageUrl(
        "about:blank",
        () => "https://www.linkedin.com/jobs/view/42/",
      ),
    ).toBe("https://www.linkedin.com/jobs/view/42/");
  });

  it("keeps the frame's own address otherwise, or when the top is unreadable", () => {
    const top = vi.fn<() => string>(() => "https://other.example/");
    expect(
      reportablePageUrl("https://boards.greenhouse.io/x/jobs/1", top),
    ).toBe("https://boards.greenhouse.io/x/jobs/1");
    expect(top).not.toHaveBeenCalled();
    expect(
      reportablePageUrl("about:blank", () => {
        throw new DOMException("cross-origin", "SecurityError");
      }),
    ).toBe("about:blank");
  });
});

const button = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild;
};

const findWorkdayForms = () => {
  const form = detectWorkdayForm(document).formElement;
  return form ? [form] : [];
};

describe("isFinalStepSubmit", () => {
  it("is final only for a Submit button, in en, es and ar", () => {
    expect(
      isFinalStepSubmit(button("<button>Submit application</button>")),
    ).toBe(true);
    expect(isFinalStepSubmit(button("<button>Enviar solicitud</button>"))).toBe(
      true,
    );
    expect(isFinalStepSubmit(button("<button>إرسال الطلب</button>"))).toBe(
      true,
    );
    expect(
      isFinalStepSubmit(
        button('<button aria-label="Submit application"></button>'),
      ),
    ).toBe(true);
  });

  it("knows the final button in French, German and Portuguese too", () => {
    for (const label of [
      "Postuler",
      "Soumettre la candidature",
      "Bewerbung absenden",
      "Enviar candidatura",
    ]) {
      expect(isFinalStepSubmit(button(`<button>${label}</button>`))).toBe(true);
    }
    for (const label of ["Suivant", "Weiter", "Continuar"]) {
      expect(isFinalStepSubmit(button(`<button>${label}</button>`))).toBe(
        false,
      );
    }
  });

  it("is not final for Next, Review or an unlabelled or missing button", () => {
    expect(isFinalStepSubmit(button("<button>Next</button>"))).toBe(false);
    expect(
      isFinalStepSubmit(button("<button>Review your application</button>")),
    ).toBe(false);
    expect(
      isFinalStepSubmit(button("<button>Save and continue</button>")),
    ).toBe(false);
    expect(isFinalStepSubmit(button("<button>التالي</button>"))).toBe(false);
    expect(isFinalStepSubmit(button("<button></button>"))).toBe(false);
    expect(isFinalStepSubmit(null)).toBe(false);
  });
});

describe("one panel across frames", () => {
  it("reads only NextJob's ownership messages", () => {
    expect(readPanelOwnership(panelOwnershipMessage(true))).toBe(true);
    expect(readPanelOwnership(panelOwnershipMessage(false))).toBe(false);
    expect(
      readPanelOwnership({ type: "frame-panel", active: true }),
    ).toBeNull();
    expect(readPanelOwnership("frame-panel")).toBeNull();
  });

  it("accepts a frame inside the page, not the page itself or a stranger", () => {
    const top = { parent: null } as unknown as Window;
    Object.assign(top, { parent: top });
    const child = { parent: top } as unknown as Window;
    const grandchild = { parent: child } as unknown as Window;
    const other = { parent: null } as unknown as Window;
    Object.assign(other, { parent: other });
    expect(isDescendantWindow(child, top)).toBe(true);
    expect(isDescendantWindow(grandchild, top)).toBe(true);
    expect(isDescendantWindow(top, top)).toBe(false);
    expect(isDescendantWindow(other, top)).toBe(false);
    // A removed frame's window has no parent.
    expect(isDescendantWindow({ parent: null }, top)).toBe(false);
  });
});

describe("ending a step watch", () => {
  it("stops once the application is over", async () => {
    renderWorkday(WORKDAY_STEP_1);
    let isActive = true;
    const onStep = vi.fn<(form: HTMLFormElement) => void>();
    watchApplicationSteps(document, findWorkdayForms, onStep, {
      isActive: () => isActive,
    });
    isActive = false;
    const form = findWorkdayForms()[0];
    if (!form) throw new Error("form missing");
    form.innerHTML = WORKDAY_STEP_2;
    await settle();
    // A later step after the stop is not followed either.
    form.innerHTML = WORKDAY_STEP_1;
    await settle();
    expect(onStep).not.toHaveBeenCalled();
  });

  it("waitForFormGone resolves when the modal closes", async () => {
    document.body.innerHTML =
      '<div class="jobs-easy-apply-modal"><form><input name="email" /></form></div>';
    const gone = waitForFormGone(
      document,
      () => detectLinkedinForm(document).formElement,
      1000,
    );
    setTimeout(() => {
      document.body.innerHTML = "";
    }, 10);
    await expect(gone).resolves.toBeUndefined();
  });
});
