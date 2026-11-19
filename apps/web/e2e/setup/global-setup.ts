import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authStatePath } from "../constants";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
const authDir = path.dirname(authStatePath);

/** Runs e2e-database.mjs; it refuses databases that are not disposable. */
export const runE2eDatabase = (command: "check" | "seed" | "remove") => {
  execSync(`node "${path.join(__dirname, "e2e-database.mjs")}" ${command}`, {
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
