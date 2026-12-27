import type { CollectionData, CollectionDataMap, DataContentTypes } from './types'

export type {
  CollectionData,
  CollectionDataOptions,
  CollectionDataSearch,
  DataField,
  DataFieldPath,
  DataItemOf,
} from './types'

/**
 * Types the project's `shared/data.ts`: the collections whose public entries are written as JSON files under `/_data/`,
 * and per collection the fields everyone may read there.
 *
 * `export default defineCollectionData(contentTypes, { team: { fields: ["name", "role"], sort: ["name"] } })`
 *
 * Pass the result as `data` to `presetModuleConfig()` and to `definePreset()`.
 */
export function defineCollectionData<
  const Types extends DataContentTypes,
  const Collections extends CollectionDataMap<Types, Collections>,
>(
  contentTypes: Types,
  collections: Collections,
  options: { warnBytes?: number } = {},
): CollectionData<Types, Collections> {
  return { contentTypes, collections, ...options }
}
