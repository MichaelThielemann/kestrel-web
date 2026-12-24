import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layerProjectData, loadLayerProject } from "../load";
import { cleanupAllFixtures, materializeFixture } from "./materialize";

const execFileAsync = promisify(execFile);

afterEach(() => {
  vi.unstubAllEnvs();
  cleanupAllFixtures();
});

describe("loading a project with a site time zone", () => {
  it("reads the cron triggers in the zone the server would, and keeps apart what the project's config names", async () => {
    const dir = materializeFixture("site-3.0");
    writeFileSync(join(dir, "nuxt.config.ts"), 'export default defineNuxtConfig({ compatibilityDate: "2026-08-28", extends: ["@michaelthielemann/kestrel-web"], runtimeConfig: { public: { kestrelTimeZone: "Europe/Berlin" } } });\n');
    await execFileAsync(join(dir, "node_modules", ".bin", "nuxt"), ["prepare", dir], { cwd: dir, env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" } });
    const load = async () => {
      const { project, issues } = await loadLayerProject(dir);
      if (project === undefined) throw new Error(`project failed to load: ${issues.map((issue) => issue.message).join("; ")}`);
      return { zone: project.input.config.cron?.timezone, data: layerProjectData(project), issues };
    };

    const fromConfig = await load();
    expect(fromConfig.issues).toEqual([]);
    expect(fromConfig.zone).toBe("Europe/Berlin");
    expect(fromConfig.data?.siteTimeZone).toBe("Europe/Berlin");
    expect(fromConfig.data?.projectCronTimeZone).toBeUndefined();

    vi.stubEnv("NUXT_PUBLIC_KESTREL_TIME_ZONE", "Asia/Kolkata");
    expect((await load()).zone).toBe("Asia/Kolkata");
  }, 60_000);
});
