import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedEmail = process.env.SEED_EMAIL ?? "me@turbostarter.dev";
const [localPart, domain] = seedEmail.split("@");

export const e2eUser = {
  email:
    process.env.E2E_USER_EMAIL ??
    `${localPart}+user@${domain ?? "turbostarter.dev"}`,
  password: process.env.E2E_USER_PASSWORD ?? process.env.SEED_PASSWORD ?? "",
};

/**
 * Browser projects run in parallel, so each signs in as its own copy of the
 * e2e user (written by setup/e2e-database.mjs): one project's writes cannot
 * change what another one counts (#563).
 */
export const e2eBrowsers = ["chrome", "firefox", "safari"] as const;
export type E2eBrowser = (typeof e2eBrowsers)[number];

export const e2eUserFor = (browser: E2eBrowser) => {
  const [local, domain] = e2eUser.email.split("@");
  return { ...e2eUser, email: `${local}-${browser}@${domain}` };
};

export const authDir = path.resolve(__dirname, ".playwright/auth");

export const authStatePathFor = (browser: E2eBrowser) =>
  path.join(authDir, `user-${browser}.json`);

/** The browser a project runs, from its `metadata` in playwright.config. */
export const projectBrowser = (project: {
  metadata: Record<string, unknown>;
}): E2eBrowser => {
  const browser = e2eBrowsers.find((b) => b === project.metadata.browser);
  if (!browser) throw new Error("Project metadata names no e2e browser.");
  return browser;
};

export const mailpitUrl = process.env.MAILPIT_URL ?? "http://localhost:8025";
