import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { Finding, Rule, RuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { anonymousHolds } from "../pipelines/field-grants";
import { docsAnchor } from "./ruleHelpers";

const RULE = "preset/media-text-origin-grant";
const AUTHZ_ROLES_MODULE = "@michaelthielemann/kestrel-authz-roles";
const TEXT_FIELDS = ["alt", "title", "description"] as const;

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function keepsOrigin(paths: readonly string[], field: string): boolean {
  return paths.includes("textOrigin") || paths.some((path) => path === `textOrigin.${field}` || path.startsWith(`textOrigin.${field}.`));
}

/**
 * A media grant in `roles.anonymousFields` that keeps `alt`, `title` or `description` for visitors but not the origin
 * recorded for that text (`textOrigin`). The server starts and the public item still carries the texts, but a visitor
 * can no longer tell a text a tool suggested from one an editor wrote. The finding names the paths to add; the
 * grant is the project's own, so the rule never edits it.
 */
export const mediaTextOriginGrantRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx: RuleContext) {
    const entry = ctx.project.input.config.modules.find((candidate) => candidate.use === AUTHZ_ROLES_MODULE);
    const authz = entry === undefined ? undefined : recordOf(effectiveModuleConfig(entry));
    if (authz === undefined || !anonymousHolds(strings(authz.anonymous), "media.read")) return [];
    const media = strings(recordOf(authz.anonymousFields)?.media);
    if (media.length === 0) return [];
    const unmarked = TEXT_FIELDS.filter((field) => media.includes(field) && !keepsOrigin(media, field));
    if (unmarked.length === 0) return [];
    const missing = unmarked.length === TEXT_FIELDS.length ? ["textOrigin"] : unmarked.map((field) => `textOrigin.${field}`);
    const finding: Finding = {
      id: RULE,
      rule: RULE,
      severity: "warning",
      tier: "source",
      where: { module: AUTHZ_ROLES_MODULE, file: ctx.project.configFile },
      message: `roles.anonymousFields.media keeps ${unmarked.join(", ")} for visitors but not ${missing.join(", ")}, so a public media item no longer says which of those texts a tool suggested`,
      suggestion: `add ${missing.map((path) => `"${path}"`).join(" and ")} to roles.anonymousFields.media`,
      fix: { kind: "manual" },
      docs: docsAnchor("preset-media-text-origin-grant"),
    };
    return [finding];
  },
};
