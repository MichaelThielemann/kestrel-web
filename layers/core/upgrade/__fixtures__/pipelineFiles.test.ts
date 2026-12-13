import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { loadLayerProject } from "../load";
import { cleanupAllFixtures, materializeFixture } from "./materialize";

const execFileAsync = promisify(execFile);

const NO_CHANGES = "const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {};";
const OVERRIDE = `const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {
  overrides: {
    deletePage: ["authn.requireUser", "authz.require:pages.delete", "references.guard:pages", "content.remove:pages", "references.unindex:pages", "links.unextract:pages", "events.emit:page.deleted"],
  },
};`;

const OWN_PIPELINES = `import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import { preset } from "~~/kestrel.config";

const adminPing = definePipeline({
  name: "adminPing",
  steps: ["authn.requireUser"],
});

export const pipelines = [...preset.pipelines, adminPing];
`;

async function prepare(): Promise<string> {
  const dir = materializeFixture("site-3.0");
  const configFile = join(dir, "kestrel.config.ts");
  const config = readFileSync(configFile, "utf8");
  if (!config.includes(NO_CHANGES)) throw new Error("the fixture's kestrel.config.ts no longer declares its pipeline changes as an empty object");
  writeFileSync(configFile, config.replace(NO_CHANGES, OVERRIDE));
  mkdirSync(join(dir, "pipelines"), { recursive: true });
  writeFileSync(join(dir, "pipelines", "index.ts"), OWN_PIPELINES);
  const nuxtBin = join(dir, "node_modules", ".bin", "nuxt");
  await execFileAsync(nuxtBin, ["prepare", dir], { cwd: dir, env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" } });
  return dir;
}

afterEach(() => {
  cleanupAllFixtures();
});

describe("pipelineFiles attribution: an own pipelines/index.ts alongside definePreset({ overrides }) in kestrel.config.ts", () => {
  it("puts overrides in kestrel.config.ts and own pipelines in pipelines/index.ts, each file and each pipeline exactly once", async () => {
    const dir = await prepare();
    const { project, issues } = await loadLayerProject(dir);
    if (project === undefined) throw new Error(`project failed to load: ${issues.map((i) => i.message).join("; ")}`);

    const configFile = join(dir, "kestrel.config.ts");
    const pipelinesFile = join(dir, "pipelines/index.ts");

    const files = project.pipelineFiles.map((f) => f.file);
    expect(new Set(files).size).toBe(files.length);

    const overrides = project.pipelineFiles.find((f) => f.file === configFile);
    expect(overrides?.pipelines).toContain("deletePage");

    const own = project.pipelineFiles.find((f) => f.file === pipelinesFile);
    expect(own?.pipelines).toContain("adminPing");
    expect(own?.pipelines).not.toContain("deletePage");

    const allNames = project.pipelineFiles.flatMap((f) => f.pipelines);
    expect(new Set(allNames).size).toBe(allNames.length);
  }, 60_000);
});
