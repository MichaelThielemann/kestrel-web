import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { PresetSink } from "./checkPreset";
import { dataConfigured, recordOf } from "./collection-data";
import { DATA_FILE_PATH, SEARCH_INDEX_PATH } from "./delivery-names";
import { searchConfigured } from "./features/delivery";

const RESERVING = [
  { name: "site-default", effect: "a page can take the address" },
  { name: "redirects-default", effect: "a redirect can cover the address" },
];

const both = (parts: readonly string[]): string => parts.join(" and ");

/**
 * Reports a module whose reserved paths leave out the folder of the search index or of the data files while
 * delivery-static writes them. delivery-static reserves its folders itself.
 */
export function checkExportPaths(modules: readonly { use: string; config?: unknown }[], sink: PresetSink): void {
  const exported = [
    ...(searchConfigured(modules) ? [{ path: SEARCH_INDEX_PATH, what: "search index" }] : []),
    ...(dataConfigured(modules) ? [{ path: DATA_FILE_PATH, what: "data files" }] : []),
  ];
  for (const { name, effect } of RESERVING) {
    const entry = modules.find(({ use }) => use === `@michaelthielemann/kestrel-${name}`);
    if (entry === undefined) continue;
    const { reservedPaths } = recordOf(effectiveModuleConfig(entry));
    const missing = exported.filter(({ path }) => !Array.isArray(reservedPaths) || !reservedPaths.includes(path));
    if (missing.length === 0) continue;
    sink.report({
      code: "preset/export-path-not-reserved",
      message: `preset: ${name} does not reserve ${both(missing.map(({ path }) => JSON.stringify(path)))}, so ${effect} of the exported ${both(missing.map(({ what }) => what))} (fix: add ${missing.length === 1 ? "it" : "them"} to reservedPaths of ${name}; presetModuleConfig() does it when the override of ${name} sets no reservedPaths)`,
    });
  }
}
