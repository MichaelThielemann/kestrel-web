import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { PORT, PUBLIC_DIR, REPO_ROOT } from "./support/env.ts";

const IMAGE = "kestrel-e2e-ci-fonts";

const build = spawnSync("pnpm", ["build"], { cwd: REPO_ROOT, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, NODE_ENV: "production", KESTREL_E2E_PUBLIC_DIR: PUBLIC_DIR } });
if (build.status !== 0) {
  console.error(`the playground build failed with status ${String(build.status)}`);
  process.exit(1);
}

const image = spawnSync("podman", ["build", "-f", join(REPO_ROOT, "e2e", "Containerfile.ci-fonts"), "-t", IMAGE, join(REPO_ROOT, "e2e")], { stdio: "inherit" });
if (image.status !== 0) process.exit(image.status ?? 1);

const run = spawnSync(
  "podman",
  [
    "run", "--rm",
    "--network", "host",
    "--userns", "keep-id",
    "--security-opt", "label=disable",
    "-v", `${REPO_ROOT}:/work`,
    "-w", "/work",
    "-e", "HOME=/tmp",
    "-e", "KESTREL_E2E_SKIP_BUILD=1",
    "-e", `KESTREL_E2E_PORT=${String(PORT)}`,
    IMAGE,
    "node", "node_modules/@playwright/test/cli.js", "test", "--config", "e2e/playwright.config.ts", "--project", "fresh", "--project", "flows",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
process.exit(run.status ?? 1);
