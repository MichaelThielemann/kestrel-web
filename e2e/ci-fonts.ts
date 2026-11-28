import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { buildPlayground, runPlaywrightInContainer } from "./support/container.ts";
import { REPO_ROOT } from "./support/env.ts";

const IMAGE = "kestrel-e2e-ci-fonts";

buildPlayground();
const image = spawnSync("podman", ["build", "-f", join(REPO_ROOT, "e2e", "Containerfile.ci-fonts"), "-t", IMAGE, join(REPO_ROOT, "e2e")], { stdio: "inherit" });
if (image.status !== 0) process.exit(image.status ?? 1);
runPlaywrightInContainer(IMAGE, ["fresh", "flows"]);
