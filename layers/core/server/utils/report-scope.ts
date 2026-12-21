import { effectiveModuleConfig, isOk } from "@michaelthielemann/kestrel";
import type { Identity } from "@michaelthielemann/kestrel-contracts/authn";
import type { Authz } from "@michaelthielemann/kestrel-contracts/authz";
import type { AdminReports } from "../../app/types/api";

const REPORTS = ["links", "references"] as const satisfies readonly (keyof AdminReports)[];

const REPORT_MODULES = {
  links: "@michaelthielemann/kestrel-links-default",
  references: "@michaelthielemann/kestrel-references-default",
} as const satisfies Record<keyof AdminReports, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `reportVerb` each report module in a module list is configured with, for the modules that set one. */
export function reportVerbsOf(modules: readonly { use: string; config?: unknown }[]): Partial<Record<keyof AdminReports, string>> {
  const verbs: Partial<Record<keyof AdminReports, string>> = {};
  for (const report of REPORTS) {
    const entry = modules.find((candidate) => candidate.use === REPORT_MODULES[report]);
    const config = entry === undefined ? undefined : effectiveModuleConfig(entry);
    if (isRecord(config) && typeof config.reportVerb === "string") verbs[report] = config.reportVerb;
  }
  return verbs;
}

/** The identity of a caller as the `me` pipeline answers it, `undefined` for an anonymous or refused caller. */
export function identityOfRun(run: { status: number; result?: unknown }): Identity | undefined {
  const { result } = run;
  if (run.status >= 400 || !isRecord(result) || typeof result.id !== "string" || !isRecord(result.claims)) return undefined;
  return { id: result.id, claims: result.claims };
}

/** The collections a report can have rows of: every type of the described model, plus `fallback` names the schema lists. */
export function collectionsOfRun(result: unknown, fallback: readonly string[]): string[] {
  const types = isRecord(result) && isRecord(result.types) ? Object.keys(result.types) : [];
  return [...new Set([...types, ...fallback])];
}

/**
 * The reports whose module drops rows for this caller: asks authz@1 whether the caller holds `<collection>.<reportVerb>` on
 * each collection, the question the module asks of every row. A report whose verb is set but whose answer cannot be had
 * (no identity, no authz, an error) counts as scoped, since the list may then be incomplete.
 */
export async function reportScopeOf(input: { verbs: Partial<Record<keyof AdminReports, string>>; collections: readonly string[]; identity: Identity | undefined; authz: Authz | undefined }): Promise<AdminReports | undefined> {
  const { verbs, collections, identity, authz } = input;
  const reports: AdminReports = {};
  for (const report of REPORTS) {
    const verb = verbs[report];
    if (verb === undefined) continue;
    if (identity === undefined || authz === undefined) {
      reports[report] = true;
      continue;
    }
    for (const collection of collections) {
      const answer = await authz.can(identity, `${collection}.${verb}`);
      if (!isOk(answer) || !answer.value) {
        reports[report] = true;
        break;
      }
    }
  }
  return Object.keys(reports).length === 0 ? undefined : reports;
}
