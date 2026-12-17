import { findCalls, objectProperty, parseTs, stringValue, walk } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { AstNode } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { Finding, Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const RULE = "preset/authn-storage-migrations";
const AUTHN_MULTI_MODULE = "@michaelthielemann/kestrel-authn-multi";
const SWITCH_HELPER = "envStorageMigrations";

function authnEntries(root: AstNode): AstNode[] {
  const entries: AstNode[] = [];
  walk(root, (node) => {
    if (node.type === "ObjectExpression" && stringValue(objectProperty(node, "use")) === AUTHN_MULTI_MODULE) entries.push(node);
  });
  return entries;
}

function setsStorageMigrations(entry: AstNode): boolean {
  const config = objectProperty(entry, "config");
  return config?.type !== "ObjectExpression" || objectProperty(config, "storageMigrations") !== undefined;
}

/**
 * A literal `authn-multi` entry of `kestrel.config.ts` without `storageMigrations`, in a config that reads
 * `KESTREL_STORAGE_MIGRATIONS` through `envStorageMigrations()` for other entries. From Kestrel 7.0 `authn-multi` has
 * the storage migration `authn-multi:username-key` and stays on `check` without the option, so a server whose
 * variable says `apply` refuses to start on accounts stored by an earlier release.
 */
export const authnStorageMigrationsRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx) {
    const source = ctx.readFile(ctx.project.configFile);
    if (source === undefined) return [];
    const root = parseTs(source);
    if (findCalls(root, SWITCH_HELPER).length === 0 || authnEntries(root).every(setsStorageMigrations)) return [];
    const finding: Finding = {
      id: RULE,
      rule: RULE,
      severity: "warning",
      tier: "source",
      where: { module: AUTHN_MULTI_MODULE, file: ctx.project.configFile },
      message: `${AUTHN_MULTI_MODULE} sets no storageMigrations while other entries read KESTREL_STORAGE_MIGRATIONS through ${SWITCH_HELPER}(); it stays on check, so with the variable at apply the start still refuses accounts stored before kestrel 7.0 until authn-multi:username-key has run`,
      suggestion: `add storageMigrations: ${SWITCH_HELPER}() to the config of the ${AUTHN_MULTI_MODULE} entry`,
      fix: { kind: "manual" },
      docs: docsAnchor("preset-authn-storage-migrations"),
    };
    return [finding];
  },
};
