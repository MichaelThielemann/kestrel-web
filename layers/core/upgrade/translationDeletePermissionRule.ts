import { effectiveModuleConfig, pipelineSteps } from "@michaelthielemann/kestrel";
import { matches } from "@michaelthielemann/kestrel-authz-roles/impl";
import type { Finding, Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const RULE = "preset/translation-delete-permission";
const AUTHZ_ROLES_MODULE = "@michaelthielemann/kestrel-authz-roles";
const REMOVE_TRANSLATION = "content.removeTranslation:";
const REQUIRE = "authz.require:";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function grants(granted: readonly string[], permission: string): boolean {
  return granted.some((entry) => matches(entry, permission));
}

function rolesOf(config: unknown): Array<[string, string[]]> {
  if (!isRecord(config) || !isRecord(config.roles)) return [];
  return Object.entries(config.roles).flatMap(([role, value]): Array<[string, string[]]> =>
    Array.isArray(value) ? [[role, value.filter((entry): entry is string => typeof entry === "string")]] : [],
  );
}

function collectionsGatedByDelete(pipelines: readonly { steps: Parameters<typeof pipelineSteps>[0] }[]): string[] {
  const collections = new Set<string>();
  for (const pipeline of pipelines) {
    const steps = pipelineSteps(pipeline.steps);
    for (const step of steps) {
      if (!step.startsWith(REMOVE_TRANSLATION)) continue;
      const collection = step.slice(REMOVE_TRANSLATION.length).split("?")[0] ?? "";
      if (steps.includes(`${REQUIRE}${collection}.delete`)) collections.add(collection);
    }
  }
  return [...collections].sort();
}

/**
 * A role of the `kestrel-authz-roles` entry that grants `<collection>.write` but not `<collection>.delete` for a
 * collection whose translation-removing pipeline requires `<collection>.delete`: such a role saves entries but cannot
 * remove a translation. Never changed automatically, the role config is the project's choice.
 */
export const translationDeletePermissionRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx) {
    const entry = ctx.project.input.config.modules.find((candidate) => candidate.use === AUTHZ_ROLES_MODULE);
    if (entry === undefined) return [];
    const collections = collectionsGatedByDelete(ctx.project.input.pipelines);
    if (collections.length === 0) return [];
    const findings: Finding[] = [];
    for (const [role, granted] of rolesOf(effectiveModuleConfig(entry))) {
      const affected = collections.filter((collection) => grants(granted, `${collection}.write`) && !grants(granted, `${collection}.delete`));
      if (affected.length === 0) continue;
      findings.push({
        id: `${RULE}:${role}`,
        rule: RULE,
        severity: "warning",
        tier: "source",
        where: { module: AUTHZ_ROLES_MODULE, file: ctx.project.configFile },
        message: `role "${role}" saves ${affected.join(", ")} but can no longer remove their translations: removing a translation deletes that language's content and version history and needs ${affected.map((c) => `${c}.delete`).join(", ")}`,
        suggestion: `grant ${affected.map((c) => `${c}.delete`).join(", ")} to "${role}" if its accounts should keep removing translations; that permission also deletes whole entries. Leave the role as it is otherwise`,
        fix: { kind: "none" },
        docs: docsAnchor("preset-translation-delete-permission"),
      });
    }
    return findings;
  },
};
