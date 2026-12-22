import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import type { PresetStep } from "../../module-registry";
import { customFieldChecks, DEFAULT_COLLECTIONS, htmlSanitizeSteps } from "../collections";
import type { PresetContext } from "../base";
import type { PresetEntry } from "../compose";
import type { FeatureModule } from "../index";
import { mountedCollections, pageRules, PATH_PIPELINES, PATHS_MOVED_EVENT } from "../paths";

export const REDIRECTS_PIPELINES = { get: "getRedirects", set: "setRedirects" } as const;
/** The pipeline that answers which editor rule redirects a path, for the rules as the editor holds them. */
export const REDIRECTS_MATCH_PIPELINE = "matchRedirects";
/** Emitted after `setRedirects` saved the rules, when the `audit` feature records changes. */
export const REDIRECTS_UPDATED_EVENT = "redirects.updated";
/** Emitted after `removeAutoRedirect` removed an automatic redirect, when the `audit` feature records changes. */
export const REDIRECTS_AUTO_REMOVED_EVENT = "redirects.autoRemoved";

function automaticRedirects(routed: boolean, audited: boolean): { pipelines: Record<string, PresetEntry<PresetStep>[]>; triggers: TriggerConfig[] } {
  if (!routed) return { pipelines: {}, triggers: [] };
  return {
    pipelines: {
      [PATH_PIPELINES.movedRedirects]: ["redirects.recordMoves", "redirects.export"],
      [PATH_PIPELINES.listAutoRedirects]: ["authn.requireUser", "authz.require:redirects.read", "redirects.listAuto"],
      [PATH_PIPELINES.removeAutoRedirect]: ["authn.requireUser", "authz.require:redirects.write", "redirects.removeAuto", "redirects.export", ...(audited ? [`events.emit:${REDIRECTS_AUTO_REMOVED_EVENT}` as const] : [])],
    },
    triggers: [
      { http: "GET /admin/redirects/auto", pipeline: PATH_PIPELINES.listAutoRedirects },
      { http: "DELETE /admin/redirects/auto/*path", pipeline: PATH_PIPELINES.removeAutoRedirect },
      { event: PATHS_MOVED_EVENT, pipeline: PATH_PIPELINES.movedRedirects },
    ],
  };
}

export default function redirects({ homeSlug, customFields, htmlFields, collections, collectionsUi, auditChanges }: PresetContext): FeatureModule {
  const models = collections ?? DEFAULT_COLLECTIONS;
  const automatic = automaticRedirects("pages" in models, auditChanges === true);
  const resolveStep = mountedCollections(models).length > 0 ? "site.route" : "site.resolve";
  return {
    modules: ["@michaelthielemann/kestrel-redirects-default"],
    pipelines: {
      [REDIRECTS_PIPELINES.get]: ["authn.identifyUser", "authz.require:redirects.read", "content.get:redirects"],
      [REDIRECTS_PIPELINES.set]: [
        "authn.requireUser",
        "authz.require:redirects.write",
        "validate.check:redirects.rules",
        ...htmlSanitizeSteps(htmlFields?.redirects),
        ...customFieldChecks("redirects", customFields?.redirects, htmlFields?.redirects),
        "redirects.validate",
        "content.set:redirects",
        "redirects.export",
        ...(auditChanges === true ? [`events.emit:${REDIRECTS_UPDATED_EVENT}` as const] : []),
      ],
      renderRedirects: ["redirects.render"],
      [REDIRECTS_MATCH_PIPELINE]: ["authn.requireUser", "authz.require:redirects.read", "redirects.match"],
      ...automatic.pipelines,
    },
    triggers: [{ http: "POST /admin/redirects/match", pipeline: REDIRECTS_MATCH_PIPELINE }, ...automatic.triggers],
    patches: [
      { pipeline: REDIRECTS_PIPELINES.set, steps: ["references.index:redirects"], when: "references", at: "after", anchor: "content.set:redirects" },
      { pipeline: "resolvePage", steps: ["redirects.lookup"], at: "before", anchor: `${resolveStep}:pages?${pageRules(homeSlug, models, collectionsUi)}` },
      { pipeline: "publishAllPages", steps: ["redirects.export"], when: "delivery", at: "end" },
    ],
  };
}
