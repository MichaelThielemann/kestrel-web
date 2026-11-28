import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { pipelineSteps } from "@michaelthielemann/kestrel/definePipeline";
import { describe, expect, it } from "vitest";
import type { PresetEntry } from "./index";

const DEFAULT_DIR = fileURLToPath(new URL("../../../../kestrel/examples/minimal", import.meta.url));
const manifestPath = resolve(process.env.KESTREL_MINIMAL_DIR ?? DEFAULT_DIR, "manifest.json");
const present = existsSync(manifestPath);

interface Manifest {
  pipelines: Array<{ name: string; steps: Array<{ spec: string }> }>;
}

const UNTIL_CORE_RELEASE = "the reference instance of the installed core release still lacks the step the preset runs";

const DIFFERENCES: Readonly<Record<string, string>> = {
  readPage: UNTIL_CORE_RELEASE,
  listPages: UNTIL_CORE_RELEASE,
  createUser: UNTIL_CORE_RELEASE,
  updateUser: UNTIL_CORE_RELEASE,
  deleteUser: UNTIL_CORE_RELEASE,
  deactivateUser: UNTIL_CORE_RELEASE,
  retryAnonymizeAuditUser: UNTIL_CORE_RELEASE,
  replicationRestore: UNTIL_CORE_RELEASE,
  activateUser: "the preset emits user.activated and relays it",
  setPassword: "the preset emits user.passwordSet and relays it",
  changePassword: "the preset emits user.passwordChanged and relays it",
  setRedirects: "the preset indexes the references of the redirect rules",
  purgeExpiredMedia: "the preset relays media.deleted",
  setSettings: "the playground configures navigation mounts, which the preset indexes and announces",
  createPage: "the playground has the accent field and its validation",
  updatePage: "the playground has the accent field and its validation",
  restorePageRevision: "the playground has the accent field; the preset without the migrations feature has no migrations.upgrade",
  login: "the playground runs the second factor and the per-account bucket",
  auditUsers: "the preset records the actor with audit.record, the reference instance with audit.recordActor",
  exportMedia: "the preset's export directory is a placeholder the host fills",
  getRedirects: "the preset cuts the answer with authz.fields",
  getSettings: "the preset resolves the links of the navigation",
  resolvePage: "the preset routes the path first with site.route",
  publishAllPages: "the preset marks every page and requests the indexes, the reference instance publishes them",
  rebuildPaths: "the preset requires system.manage, the reference instance pages.manage",
  listMediaFolders: "the preset requires media.list, the reference instance media.read",
};

function read<T>(path: string): T {
  return boundaryCast<T>(JSON.parse(readFileSync(path, "utf-8")), "json");
}

describe("the preset's playground against examples/minimal of the installed core release", () => {
  it.runIf(Boolean(process.env.CI))("finds the reference instance's manifest in CI", () => {
    expect(present, `${manifestPath} is missing; check the reference checkout of the workflow`).toBe(true);
  });

  it.skipIf(!present)("differs in no pipeline that is not listed with a reason", () => {
    const preset = read<{ pipelines: Record<string, PresetEntry<string>[]> }>(fileURLToPath(new URL("./__fixtures__/playground.json", import.meta.url))).pipelines;
    const reference = new Map(read<Manifest>(manifestPath).pipelines.map((pipeline) => [pipeline.name, pipeline.steps.map((step) => step.spec)]));
    const unexplained: string[] = [];
    for (const [name, entries] of Object.entries(preset)) {
      const steps = reference.get(name);
      if (steps === undefined || JSON.stringify(pipelineSteps(entries)) === JSON.stringify(steps)) continue;
      if (!Object.hasOwn(DIFFERENCES, name)) unexplained.push(`${name}: preset ${JSON.stringify(pipelineSteps(entries))} against reference ${JSON.stringify(steps)}`);
    }
    expect(unexplained).toEqual([]);
  });
});
