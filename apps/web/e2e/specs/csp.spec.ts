import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

/**
 * The local production build runs on plain http (#547): its policy must not
 * upgrade requests to an https port that does not exist, or Chrome takes
 * the failed upgrades as being offline and WebKit cannot sign in.
 */
test("the local http build does not upgrade requests to https", async ({
  page,
}) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL),
    "only for the local http build Playwright starts",
  );

  for (const path of ["/", pathsConfig.auth.login]) {
    const response = await page.goto(path);
    const policy = response?.headers()["content-security-policy"] ?? "";

    expect(policy).toContain("default-src 'self'");
    expect(policy).not.toContain("upgrade-insecure-requests");
  }
});
