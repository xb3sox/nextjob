import { execFileSync, execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authDir, e2eBrowsers, e2eUser } from "../constants";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

/** Runs e2e-database.mjs; it refuses databases that are not disposable. */
export const runE2eDatabase = (command: "check" | "seed" | "remove") => {
  const script = path.join(__dirname, "e2e-database.mjs");
  const users = [e2eUser.email, ...e2eBrowsers].join(",");
  execFileSync("node", [script, command, users], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
};

export default async () => {
  mkdirSync(authDir, { recursive: true });

  // Before any write: migrations, users and the job listing all go here.
  runE2eDatabase("check");

  execSync("pnpm -F @workspace/db db:migrate", {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });

  execSync("pnpm -F @workspace/auth db:seed", {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });

  runE2eDatabase("seed");
};
