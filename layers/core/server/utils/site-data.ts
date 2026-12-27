import { configuredDataCollections } from '../../pipelines/collection-data'

const DELIVERY_MODULE = '@michaelthielemann/kestrel-delivery-static'

/** The file a project names the collections in that are published as data files. */
export const SITE_DATA_ENTRY = 'shared/data.ts'

/** What `shared/data.ts` says about the collections it publishes. */
export interface SiteData {
  collections: Readonly<Record<string, unknown>>
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** What the default export of `shared/data.ts` says; throws with the cause and the fix for one `defineCollectionData()` did not build. */
export function siteDataOf(exported: unknown): SiteData {
  if (!isRecord(exported) || !isRecord(exported.collections))
    throw new Error(
      `${SITE_DATA_ENTRY} has no default export of defineCollectionData() (fix: export default defineCollectionData(contentTypes, { … }))`,
    )
  return { collections: exported.collections }
}

/**
 * Compares the collections `shared/data.ts` names with those delivery-static writes data files of. `failure`: one the
 * file names is not published, so a page that lists it has no entries. `warning`: one is published that the file does
 * not name.
 */
export function siteDataProblem(
  modules: readonly { use: string; config?: unknown }[],
  data: SiteData,
): { failure?: string; warning?: { message: string; hint: string } } {
  const written = configuredDataCollections(modules)
  const lost = Object.keys(data.collections)
    .filter((name) => !Object.hasOwn(written, name))
    .join(', ')
  if (lost !== '' && !modules.some(({ use }) => use === DELIVERY_MODULE)) {
    return {
      failure: `shared/data.ts names ${lost}, but the site has no delivery-static, which writes the data files, so useCollectionData() finds no entries (fix: add "delivery" to features and pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take ${lost} out of it)`,
    }
  }
  if (lost !== '') {
    return {
      failure: `shared/data.ts names ${lost}, but delivery-static writes no data files of them, so useCollectionData() finds no entries and the export refuses a page that lists them (fix: pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take ${lost} out of it)`,
    }
  }
  const unnamed = Object.keys(written)
    .filter((name) => !Object.hasOwn(data.collections, name))
    .join(', ')
  if (unnamed === '') return {}
  return {
    warning: {
      message: `delivery-static writes data files of ${unnamed}, which shared/data.ts does not name, so useCollectionData() does not know their fields`,
      hint: `name ${unnamed} in shared/data.ts and pass that file as data to presetModuleConfig() and definePreset()`,
    },
  }
}
