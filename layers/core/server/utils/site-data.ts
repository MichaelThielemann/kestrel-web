import { configuredDataCollections } from "../../pipelines/collection-data";

/** What `shared/data.ts` says about the collections it publishes. */
export interface SiteData {
  collections: Readonly<Record<string, unknown>>;
}

/**
 * Compares the collections `shared/data.ts` names with those delivery-static writes data files of. `failure`: one the
 * file names is not published, so a page that lists it has no entries. `warning`: one is published that the file does
 * not name.
 */
export function siteDataProblem(modules: readonly { use: string; config?: unknown }[], data: SiteData): { failure?: string; warning?: string } {
  const written = configuredDataCollections(modules);
  const lost = Object.keys(data.collections).filter((name) => !Object.hasOwn(written, name)).join(", ");
  if (lost !== "") {
    return { failure: `shared/data.ts names ${lost}, but delivery-static writes no data files of them, so useCollectionData() finds no entries and the export refuses a page that lists them (fix: pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take ${lost} out of it)` };
  }
  const unnamed = Object.keys(written).filter((name) => !Object.hasOwn(data.collections, name)).join(", ");
  if (unnamed === "") return {};
  return { warning: `delivery-static writes data files of ${unnamed}, which shared/data.ts does not name, so useCollectionData() does not know their fields (fix: name ${unnamed} in shared/data.ts and pass that file as data to presetModuleConfig() and definePreset())` };
}
