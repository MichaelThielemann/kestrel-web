import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { layerProjectData, loadLayerProject } from "../load";
import { cleanupAllFixtures, materializeFixture } from "./materialize";

const execFileAsync = promisify(execFile);

afterEach(() => {
  cleanupAllFixtures();
});

describe("a project whose shared/field-types.ts does not load", () => {
  it("reports the file itself and still reads the collection UI, the site model and the layouts", async () => {
    const dir = materializeFixture("site-3.0");
    await execFileAsync(join(dir, "node_modules", ".bin", "nuxt"), ["prepare", dir], { cwd: dir, env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" } });
    writeFileSync(join(dir, "shared", "field-types.ts"), "export default 42;\n");

    const { project, issues } = await loadLayerProject(dir);
    if (project === undefined) throw new Error(`project failed to load: ${issues.map((issue) => issue.message).join("; ")}`);

    expect(issues.map((issue) => issue.file)).toEqual(["shared/field-types.ts"]);
    expect(issues[0]?.message).toContain("defineFieldTypes()");
    const data = layerProjectData(project);
    expect(data?.fieldTypes).toBeUndefined();
    expect(Object.keys(data?.collectionsUi ?? {})).not.toEqual([]);
    expect(data?.contentTypes).toBeDefined();
  }, 60_000);
});
