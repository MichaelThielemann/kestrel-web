import { describe, expect, it } from "vitest";
import type { LoadedProject, RuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { renderProblemsRule } from "./renderProblemsRule";
import { layerRules } from "./rules";

const RENDERER = "@michaelthielemann/kestrel-renderer-nuxt";

function contextFor(modules: LoadedProject["input"]["config"]["modules"]): RuleContext {
  const project: LoadedProject = {
    input: { config: { modules, triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: "kestrel-web",
    configFile: "/fake/kestrel.config.ts",
    moduleFiles: new Map(),
    pipelineFiles: [],
  };
  return { root: "/fake", scratch: "/fake", project, bootCheck: { errors: [], warnings: [], notChecked: [] }, readFile: () => undefined, answers: new Map() };
}

describe("preset/fail-on-render-problems", () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(renderProblemsRule);
  });

  it.each([true, false])("reports the key set to %s as an error and names every way out", async (value) => {
    const findings = await renderProblemsRule.check(contextFor([{ use: RENDERER, config: { failOnRenderProblems: value } }]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ rule: "preset/fail-on-render-problems", severity: "error", fix: { kind: "manual" }, where: { module: RENDERER, file: "/fake/kestrel.config.ts" } });
    expect(findings[0]?.message).toContain("keeps its previous version online");
    for (const way of ["remove failOnRenderProblems", "fix it", "hide or remove it on the page", "catch its own error and show a fallback", "keep a component", "by a migration"]) expect(findings[0]?.suggestion).toContain(way);
  });

  it("says nothing without the key or without the renderer", async () => {
    expect(await renderProblemsRule.check(contextFor([{ use: RENDERER, config: { fetchTimeoutMs: 1000 } }, { use: "other", config: { failOnRenderProblems: true } }]))).toEqual([]);
    expect(await renderProblemsRule.check(contextFor([{ use: RENDERER }]))).toEqual([]);
    expect(await renderProblemsRule.check(contextFor([]))).toEqual([]);
  });
});
