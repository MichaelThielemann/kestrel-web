import { findCalls, objectProperty, parseTs, stringValue, walk } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { AstNode } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { Finding, Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const RULE = "preset/authn-storage-migrations";
const AUTHN_MULTI_MODULE = "@michaelthielemann/kestrel-authn-multi";
const SWITCH_HELPER = "envStorageMigrations";

function moduleEntries(root: AstNode): { authn: AstNode[]; others: AstNode[] } {
  const authn: AstNode[] = [];
  const others: AstNode[] = [];
  walk(root, (node) => {
    if (node.type !== "ObjectExpression") return;
    const use = stringValue(objectProperty(node, "use"));
    if (use === AUTHN_MULTI_MODULE) authn.push(node);
    else if (use !== undefined) others.push(node);
  });
  return { authn, others };
}

function appliesMigrations(entry: AstNode): boolean {
  const config = objectProperty(entry, "config");
  return config?.type === "ObjectExpression" && stringValue(objectProperty(config, "storageMigrations")) === "apply";
}

function setsStorageMigrations(entry: AstNode): boolean {
  const config = objectProperty(entry, "config");
  return config?.type !== "ObjectExpression" || objectProperty(config, "storageMigrations") !== undefined;
}

/**
 * A literal `authn-multi` entry of `kestrel.config.ts` without `storageMigrations`, in a config that reads
 * `KESTREL_STORAGE_MIGRATIONS` through `envStorageMigrations()` or sets `storageMigrations: "apply"` on other entries. From Kestrel 7.0 `authn-multi` has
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
    const { authn, others } = moduleEntries(root);
    if (authn.every(setsStorageMigrations)) return [];
    const readsSwitch = findCalls(root, SWITCH_HELPER).length > 0;
    if (!readsSwitch && !others.some(appliesMigrations)) return [];
    const finding: Finding = {
      id: RULE,
      rule: RULE,
      severity: "warning",
      tier: "source",
      where: { module: AUTHN_MULTI_MODULE, file: ctx.project.configFile },
      message: readsSwitch
        ? `${AUTHN_MULTI_MODULE} sets no storageMigrations while other entries read KESTREL_STORAGE_MIGRATIONS through ${SWITCH_HELPER}(); it stays on check, so with the variable at apply the start still refuses accounts stored before kestrel 7.0 until authn-multi:username-key has run`
        : `${AUTHN_MULTI_MODULE} sets no storageMigrations while other entries set it to apply; it stays on check, so the start still refuses accounts stored before kestrel 7.0 until authn-multi:username-key has run`,
      suggestion: readsSwitch
        ? `add storageMigrations: ${SWITCH_HELPER}() to the config of the ${AUTHN_MULTI_MODULE} entry`
        : `add storageMigrations: "apply" to the config of the ${AUTHN_MULTI_MODULE} entry, as on the other entries`,
      fix: { kind: "manual" },
      docs: docsAnchor("preset-authn-storage-migrations"),
    };
    return [finding];
  },
};
