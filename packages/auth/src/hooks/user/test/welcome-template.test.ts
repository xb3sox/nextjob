import { describe, expect, it, vi } from "vitest";

import { EmailTemplate } from "@workspace/email";

// Rendering needs no provider credentials; skip their env checks.
vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const { getTemplate } = await import("@workspace/email/templates");

const variables = {
  roleUrl: "https://nextjob.example/dashboard/jobs",
  cvUrl: "https://nextjob.example/dashboard/career",
};

describe("welcome email template", () => {
  it.each(["en", "es", "ar"])(
    "renders in %s with both next steps",
    async (locale) => {
      const { html, text, subject } = await getTemplate({
        id: EmailTemplate.WELCOME,
        locale,
        variables,
      });

      expect(subject).toBeTruthy();
      expect(subject).not.toContain("nextjob.welcome");
      expect(text).not.toContain("nextjob.welcome");
      expect(html).toContain(variables.roleUrl);
      expect(html).toContain(variables.cvUrl);
    },
  );

  it("translates the subject for each language", async () => {
    const subjects = await Promise.all(
      ["en", "es", "ar"].map(
        async (locale) =>
          (await getTemplate({ id: EmailTemplate.WELCOME, locale, variables }))
            .subject,
      ),
    );

    expect(new Set(subjects).size).toBe(3);
  });

  it("lays out Arabic right to left", async () => {
    const { html } = await getTemplate({
      id: EmailTemplate.WELCOME,
      locale: "ar",
      variables,
    });

    expect(html).toMatch(/dir="rtl"/);
  });
});
