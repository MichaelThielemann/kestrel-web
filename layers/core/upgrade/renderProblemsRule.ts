import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const RENDERER_NUXT_MODULE = "@michaelthielemann/kestrel-renderer-nuxt";
const RULE = "preset/fail-on-render-problems";
const KEY = "failOnRenderProblems";

/**
 * A `kestrel-renderer-nuxt` entry that sets `failOnRenderProblems`: the module has no such option and refuses the
 * start. A page whose render left a block out is always refused and keeps its previous export.
 */
export const renderProblemsRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx) {
    const entry = ctx.project.input.config.modules.find((candidate) => candidate.use === RENDERER_NUXT_MODULE);
    const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry);
    if (typeof config !== "object" || config === null || !Object.hasOwn(config, KEY)) return [];
    return [
      {
        id: RULE,
        rule: RULE,
        severity: "error",
        tier: "source",
        where: { module: RENDERER_NUXT_MODULE, file: ctx.project.configFile },
        message: `${RENDERER_NUXT_MODULE} has no option ${KEY} and refuses the start with it: a page whose render left a block out is never exported and keeps its previous version online`,
        suggestion: `remove ${KEY}; for a block that fails, fix it, hide or remove it on the page, or let it catch its own error and show a fallback; for a retired block type, keep a component or remove the stored blocks by a migration`,
        fix: { kind: "manual" },
        docs: docsAnchor("preset-fail-on-render-problems"),
      },
    ];
  },
};
