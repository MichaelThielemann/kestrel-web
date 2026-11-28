import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { pipelineSteps } from "@michaelthielemann/kestrel/definePipeline";
import { describe, expect, it } from "vitest";
import type { PresetEntry } from "./index";

interface Deviation {
  reason: string;
  preset: string[];
  references: string[][];
  converges?: boolean;
}

interface Manifest {
  pipelines: Array<{ name: string; steps: Array<{ spec: string }> }>;
}

const root = fileURLToPath(new URL("../../..", import.meta.url));
const candidates = [resolve(root, "../kestrel/examples/minimal"), resolve(root, "../../kestrel/examples/minimal")];
const dir = process.env.KESTREL_MINIMAL_DIR === undefined ? (candidates.find((candidate) => existsSync(resolve(candidate, "manifest.json"))) ?? candidates[0]!) : resolve(process.env.KESTREL_MINIMAL_DIR);
const manifestPath = resolve(dir, "manifest.json");
const present = existsSync(manifestPath);

function read<T>(path: string): T {
  return boundaryCast<T>(JSON.parse(readFileSync(path, "utf-8")), "json");
}

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((step, index) => step === b[index]);
}

function findings(preset: Record<string, PresetEntry<string>[]>, reference: ReadonlyMap<string, string[]>, deviations: Readonly<Record<string, Deviation>>): string[] {
  const found: string[] = [];
  for (const [name, entries] of Object.entries(preset)) {
    const steps = reference.get(name);
    if (steps === undefined) continue;
    const own = pipelineSteps(entries);
    const deviation = Object.hasOwn(deviations, name) ? deviations[name] : undefined;
    if (deviation === undefined) {
      if (!same(own, steps)) found.push(`${name}: not listed, preset ${JSON.stringify(own)} against reference ${JSON.stringify(steps)}`);
      continue;
    }
    if (!same(own, deviation.preset)) found.push(`${name}: the preset changed, now ${JSON.stringify(own)}, listed ${JSON.stringify(deviation.preset)}`);
    const accepted = deviation.references.some((listed) => same(listed, steps)) || (deviation.converges === true && same(own, steps));
    if (!accepted) found.push(`${name}: the reference is ${JSON.stringify(steps)}, listed ${JSON.stringify(deviation.references)}${deviation.converges === true ? " or the preset's steps" : ""}`);
  }
  return found;
}

const preset = read<{ pipelines: Record<string, PresetEntry<string>[]> }>(fileURLToPath(new URL("./__fixtures__/playground.json", import.meta.url))).pipelines;
const deviations = read<Record<string, Deviation>>(fileURLToPath(new URL("./__fixtures__/minimal-differences.json", import.meta.url)));

describe("the preset's playground against examples/minimal of the installed core release", () => {
  it.runIf(Boolean(process.env.CI))("finds the reference instance's manifest in CI", () => {
    expect(present, `${manifestPath} is missing; check the reference checkout of the workflow`).toBe(true);
  });

  it.skipIf(!present)(`differs only as listed, in the steps listed (${manifestPath})`, () => {
    const reference = new Map(read<Manifest>(manifestPath).pipelines.map((pipeline) => [pipeline.name, pipeline.steps.map((step) => step.spec)]));
    expect(findings(preset, reference, deviations)).toEqual([]);
  });

  it.skipIf(!present)(`reports a security step removed from a listed pipeline of the reference instance (${manifestPath})`, () => {
    const reference = new Map(read<Manifest>(manifestPath).pipelines.map((pipeline) => [pipeline.name, pipeline.steps.map((step) => step.spec)]));
    for (const [name, step] of [["createUser", "authz.require:users.manage"], ["createPage", "authz.require:pages.write"], ["login", "ratelimit.check:login"]] as const) {
      const steps = reference.get(name);
      if (steps === undefined || !steps.includes(step)) continue;
      const changed = new Map(reference).set(name, steps.filter((s) => s !== step));
      expect(findings(preset, changed, deviations).filter((line) => line.startsWith(`${name}:`)), `${name} without ${step}`).not.toEqual([]);
    }
  });

  it("reports a security step removed from a listed pipeline, an unlisted difference and a changed preset", () => {
    const full = ["authn.requireUser", "authz.requireRole", "authz.require:users.manage", "authn.requireRecentAuth:300", "authn.createUser"];
    const old = ["authn.requireUser", "authz.requireRole", "authz.require:users.manage", "authn.createUser"];
    const listed = { createUser: { reason: "r", preset: full, references: [old], converges: true } };
    const run = (own: string[], steps: string[], table: Record<string, Deviation> = listed) => findings({ createUser: own }, new Map([["createUser", steps]]), table);
    expect(run(full, full)).toEqual([]);
    expect(run(full, old)).toEqual([]);
    expect(run(full, full.filter((step) => step !== "authz.require:users.manage"))).not.toEqual([]);
    expect(run(full, full.filter((step) => step !== "authn.requireRecentAuth:300"))).toEqual([]);
    expect(run(full, old.filter((step) => step !== "authz.require:users.manage"))).not.toEqual([]);
    expect(run(full, full, {})).toEqual([]);
    expect(run(full, old, {})).not.toEqual([]);
    expect(run(old, old, listed)).not.toEqual([]);
    expect(run(full, full, { createUser: { reason: "r", preset: full, references: [old] } })).not.toEqual([]);
  });
});
