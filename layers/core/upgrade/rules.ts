import type { Finding, Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import type { PipelineDefinition, PipelineEntry } from "@michaelthielemann/kestrel/definePipeline";
import { checkPreset, isGuardStep, isWriteCompanion } from "../pipelines/checkPreset";
import type { PresetOptions } from "../pipelines/checkPreset";
import { rawHtmlRule } from "./rawHtmlRule";
import { deliveryDependenciesRule } from "./deliveryDependenciesRule";
import { layerProjectData } from "./load";
import { robotsPolicyRule } from "./robotsPolicyRule";
import { nuxtFloorRule, workspaceEntriesRule } from "./workspaceEntriesRule";
import { workspaceReviewRule } from "./workspaceReviewRule";
import { docsAnchor, presetOptionsCast } from "./ruleHelpers";

/** Every `checkPreset()` problem, one manual finding each. */
export const presetProblemsRule: Rule = {
  id: "preset/problem",
  check(ctx) {
    const data = layerProjectData(ctx.project);
    if (data === undefined) return [];
    return data.presetProblems.map(
      (problem, i): Finding => ({
        id: `${problem.code}:${problem.pipeline ?? i}`,
        rule: problem.code,
        severity: "error",
        tier: "source",
        where: problem.pipeline === undefined ? {} : { pipeline: problem.pipeline },
        message: problem.message,
        suggestion: "resolve the override or configuration that causes this, then run check again",
        fix: { kind: "manual" },
        docs: docsAnchor("preset-problem"),
      }),
    );
  },
};

const INDEX_STEP = /^site\.(?:indexPath:|indexMounts$)/;
const ANNOUNCE_STEP = "site.announcePaths";

function isPathStep(step: string): boolean {
  return INDEX_STEP.test(step) || step === ANNOUNCE_STEP || step.startsWith("site.attachPaths:") || step.startsWith("site.route:");
}

function flatSteps(def: PipelineDefinition | undefined): string[] {
  return (def?.steps ?? []).filter((s: PipelineEntry): s is string => typeof s === "string");
}

function defaultPipelineOf(cast: PresetOptions, name: string): PipelineDefinition | undefined {
  const { preset } = checkPreset({ ...cast, overrides: {} });
  return preset.pipelines.find((p) => p.name === name);
}

/** An override lacks a step the preset's default of that pipeline runs — information only, never changed automatically. Field steps, path steps, guard steps and write companions are left out: the preset's own composition check reports those. */
export const overrideDriftRule: Rule = {
  id: "preset/override-drift",
  check(ctx) {
    const cast = presetOptionsCast(ctx);
    if (cast === undefined) return [];
    const overrideNames = Object.keys(cast.overrides ?? {});
    if (overrideNames.length === 0) return [];
    const findings: Finding[] = [];
    for (const name of overrideNames) {
      const defaultSteps = flatSteps(defaultPipelineOf(cast, name));
      const overriddenSteps = new Set(flatSteps(ctx.project.input.pipelines.find((p) => p.name === name)));
      const missing = defaultSteps.filter((s) => !overriddenSteps.has(s) && !s.startsWith("authz.fields:") && !isPathStep(s) && !isGuardStep(s) && !isWriteCompanion(s));
      if (missing.length === 0) continue;
      findings.push({
        id: `preset/override-drift:${name}`,
        rule: "preset/override-drift",
        severity: "info",
        tier: "source",
        where: { pipeline: name },
        message: `override for "${name}" lacks ${missing.map((s) => `"${s}"`).join(", ")}, which the preset's default runs`,
        suggestion: "review whether the override should include it too; never changed automatically",
        fix: { kind: "none" },
        docs: docsAnchor("preset-override-drift"),
      });
    }
    return findings;
  },
};

/**
 * The layer's rules for `kestrel upgrade`. A rule carries the layer version in which the change it guards
 * against arrived, so a run that names the layer version the project comes from (`--from-host`) leaves out
 * the rules that version has already passed. `preset/problem` and `preset/override-drift` carry none: they
 * compare the project with the composition of the installed layer, whatever version the project comes from.
 */
export const layerRules: readonly Rule[] = [presetProblemsRule, overrideDriftRule, deliveryDependenciesRule, workspaceEntriesRule, nuxtFloorRule, workspaceReviewRule, robotsPolicyRule, rawHtmlRule];
