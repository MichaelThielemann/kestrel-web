import type { RunResult } from "@michaelthielemann/kestrel";
import { correctName } from "@michaelthielemann/kestrel-contracts/helpers/identifiers";
import { isRecord, parsedConfigOf } from "../../pipelines/module-config";

type Names = Readonly<Record<string, unknown>>;

/** The fields of `resource` (a collection, `media` or `users`) an account sees whole and may therefore change; `"all"` when no field grant keeps it to some. */
export type FieldAccess = (resource: string) => "all" | readonly string[];

const AUTHZ_ROLES = "@michaelthielemann/kestrel-authz-roles";

const recordOf = (value: unknown): Names => (isRecord(value) ? value : {});
const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : []);
const byName = (record: unknown): Names => Object.fromEntries(Object.entries(recordOf(record)).map(([name, value]) => [correctName(name).value, value]));

function wholeFields(paths: readonly string[]): string[] {
  return paths.filter((path) => !path.includes(".")).map((path) => path.replace(/\[\]$/, ""));
}

/**
 * The fields the account that ran the `me` pipeline sees, by the `fields` and `anonymousFields` of the `authz-roles`
 * entry in `modules`, joined as that module joins them. An answer without an account, as from a project that replaced
 * the pipeline, counts as `"all"`: the server still refuses what the account must not change.
 */
export function fieldAccessOf(modules: readonly { use: string; config?: unknown }[], me: Pick<RunResult, "status" | "result">): FieldAccess {
  const config = parsedConfigOf(modules, AUTHZ_ROLES)?.parsed;
  const claims = me.status < 400 && isRecord(me.result) ? me.result.claims : undefined;
  if (config === undefined || !isRecord(claims)) return () => "all";
  const held = claims[String(config.roleClaim)];
  const known = byName(config.roles);
  const grants = byName(config.fields);
  const roles = (typeof held === "string" ? [held] : listOf(held)).filter((role) => Object.hasOwn(known, role));
  const anonymous = recordOf(config.anonymousFields);
  return (resource) => {
    const own = roles.map((role) => recordOf(grants[role])[resource]);
    if (own.length === 0 || own.includes(undefined)) return "all";
    return [...new Set([...own, anonymous[resource]].flatMap((paths) => wholeFields(listOf(paths))))];
  };
}
