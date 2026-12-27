import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { ContentModel } from '@michaelthielemann/kestrel-contracts/content'
import { publishedDataFields } from '@michaelthielemann/kestrel-delivery-static/impl'
import { boundaryCast } from '../app/utils/cast'
import type { CollectionData } from '../collection-data/index'
import { collectionFieldSchemas } from '../field-bounds'
import type { FieldTypes } from '../field-types'
import { DATA_FILE_PIPELINE } from './delivery-names'
import { anonymousHolds } from './field-grants'
import { hiddenBlockFields } from './hidden-blocks'
import type { HiddenBlockUi } from './hidden-blocks'
import { holdsMember } from './json-members'
import {
  configuredDataCollections,
  declaredFieldType,
  recordOf,
  referenceTargetOf,
  workflowCondition,
} from './collection-data'
import type { CollectionDataSources } from './collection-data'
import { schemasOf } from './reference-schemas'
import type { CollectionModel } from './collections'
import type { PresetSink } from './checkPreset'

type ModuleList = readonly { use: string; config?: unknown }[]
type FieldEntry = string | { whole: string }

const DELIVERY_MODULE = '@michaelthielemann/kestrel-delivery-static'
const CONTENT_MODULE = '@michaelthielemann/kestrel-content-default'
const AUTHZ_MODULE = '@michaelthielemann/kestrel-authz-roles'
const VALIDATE_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'
const MEDIA = 'media'
const DERIVED_MEMBERS = new Set(['_path', '_lang'])

/** What {@link checkCollectionData} reads of a `definePreset()` call. */
export interface CollectionDataCheck {
  modules: ModuleList
  data: CollectionData | undefined
  collections: Readonly<Record<string, CollectionModel>>
  collectionsUi: Readonly<Record<string, HiddenBlockUi>> | undefined
  fieldTypes: FieldTypes | undefined
  workflowLive: CollectionDataSources['workflowLive']
  delivery: boolean
  /** Whether the preset composes the pipeline that answers the data files. */
  served: boolean
  images: boolean
}

const plain = (path: string): string => path.replaceAll('[]', '')

function covers(granted: readonly string[], path: string): boolean {
  const wanted = plain(path)
  return granted.some((grant) => wanted === plain(grant) || wanted.startsWith(`${plain(grant)}.`))
}

function configOf(modules: ModuleList, use: string): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === use)
  return entry === undefined ? {} : recordOf(effectiveModuleConfig(entry))
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function fieldEntries(collection: unknown): FieldEntry[] {
  const { fields } = recordOf(collection)
  if (!Array.isArray(fields)) return []
  return fields.flatMap((field: unknown): FieldEntry[] => {
    if (typeof field === 'string') return [field]
    const { whole } = recordOf(field)
    return typeof whole === 'string' ? [{ whole }] : []
  })
}

const pathOf = (field: FieldEntry): string => (typeof field === 'string' ? field : field.whole)

function publishedFields(modules: ModuleList, images: boolean): Record<string, string[]> | undefined {
  const { types, data } = configOf(modules, DELIVERY_MODULE)
  const content = configOf(modules, CONTENT_MODULE)
  try {
    return publishedDataFields(
      boundaryCast<Parameters<typeof publishedDataFields>[0]>({ types: types ?? {}, data }, 'host'),
      boundaryCast<ContentModel>(content, 'host'),
      { images },
    )
  } catch {
    return undefined
  }
}

function checkLive(name: string, configured: unknown, input: CollectionDataCheck, sink: PresetSink): void {
  const { liveWhen } = recordOf(configured)
  const written = recordOf(liveWhen)
  const says = (field: string): string =>
    Object.hasOwn(written, field)
      ? `when ${JSON.stringify(field)} is ${JSON.stringify(written[field])}`
      : `whatever ${JSON.stringify(field)} is`
  const workflow = workflowCondition(name, {
    declared: input.collections,
    collectionsUi: input.collectionsUi,
    workflowLive: input.workflowLive,
  })
  for (const [field, live] of Object.entries(workflow)) {
    if (written[field] === live) continue
    sink.report({
      code: 'preset/data-live-differs',
      message: `preset: the data files publish an entry of "${name}" ${says(field)}, although the workflow of "${name}" makes it public when it is ${JSON.stringify(live)} (fix: leave ${JSON.stringify(field)} out of where in shared/data.ts, or set liveWhen.${field} of data.collections.${name} to ${JSON.stringify(live)} in a hand-written module list)`,
    })
  }
  for (const [field, wanted] of Object.entries(input.data?.collections[name]?.where ?? {})) {
    if (wanted === undefined || written[field] === wanted || Object.hasOwn(workflow, field)) continue
    const value = JSON.stringify(wanted)
    sink.report({
      code: 'preset/data-where-differs',
      message: `preset: the data files publish an entry of "${name}" ${says(field)}, although shared/data.ts holds it back unless it is ${value} (fix: set liveWhen.${field} of data.collections.${name} to ${value} in a hand-written module list, or pass the same data to presetModuleConfig())`,
    })
  }
}

function checkSearch(input: CollectionDataCheck, sink: PresetSink): void {
  const { enabled, collections } = recordOf(configOf(input.modules, DELIVERY_MODULE).search)
  const lost = Object.entries(input.data?.collections ?? {})
    .filter(
      ([name, { search }]) => search !== undefined && !(enabled === true && Object.hasOwn(recordOf(collections), name)),
    )
    .map(([name]) => name)
  if (lost.length === 0) return
  const what = `preset: visitors do not find the entries of ${lost.map((name) => JSON.stringify(name)).join(', ')} in the site search, although shared/data.ts offers them`
  const names = lost.join(', ')
  sink.warn(
    enabled === true
      ? {
          code: 'preset/data-search-not-configured',
          message: `${what}: search.collections of delivery-static does not name the collection`,
          hint: `pass the same data to presetModuleConfig(), or list ${names} in search.collections of a hand-written module list`,
        }
      : {
          code: 'preset/data-search-off',
          message: `${what}: delivery-static writes no search index`,
          hint: `set search: true in presetModuleConfig(), or search.enabled of delivery-static in a hand-written module list; or remove search from ${names} in shared/data.ts`,
        },
  )
}

function checkFields(name: string, configured: unknown, input: CollectionDataCheck, sink: PresetSink): void {
  const entries = fieldEntries(configured)
  const blocks = hiddenBlockFields({ collections: input.collections, collectionsUi: input.collectionsUi })[name] ?? []
  const trees = entries.map(pathOf).filter((path) => covers(blocks, path))
  if (trees.length > 0) {
    sink.report({
      code: 'preset/data-block-field',
      message: `preset: the data files publish ${trees.join(', ')} of "${name}", which holds content blocks, those an editor hid among them (fix: publish a field of its own for the text instead)`,
    })
  }
  const schemas = {
    ...schemasOf(configOf(input.modules, VALIDATE_MODULE)),
    ...collectionFieldSchemas(input.collections, input.collectionsUi, input.fieldTypes ?? {}),
  }
  const overrides = recordOf(recordOf(input.collectionsUi?.[name]).fieldOverrides)
  const unknown = entries.map(pathOf).filter((path) => {
    const [field = '', ...members] = plain(path).split('.')
    if (members.length === 0 || referenceTargetOf(input.collections[name], field) !== undefined) return false
    return !holdsMember({ override: overrides[field], schema: schemas[`${name}.${field}`] }, members.join('.'))
  })
  if (unknown.length > 0) {
    sink.report({
      code: 'preset/data-json-member',
      message: `preset: the data files publish ${unknown.join(', ')} of "${name}", which the field cannot hold, so every entry would have null there (fix: write the name as the repeater or the field type declares it)`,
    })
  }
}

interface Grants {
  readable: (collection: string) => boolean
  fields: (resource: string) => string[]
}

function grantsOf(modules: ModuleList): Grants {
  const authz = configOf(modules, AUTHZ_MODULE)
  const anonymous = strings(authz.anonymous)
  const granted = recordOf(authz.anonymousFields)
  const fields = (resource: string): string[] => (Object.hasOwn(granted, resource) ? strings(granted[resource]) : [])
  return {
    fields,
    readable: (resource) => anonymousHolds(anonymous, `${resource}.read`) && Object.hasOwn(granted, resource),
  }
}

function checkGrants(
  name: string,
  configured: unknown,
  published: Record<string, string[]>,
  grants: Grants,
  input: CollectionDataCheck,
  sink: PresetSink,
): void {
  const confirmed = input.data?.collections[name]?.confirmPublic
  const names = Array.isArray(confirmed) ? strings(confirmed) : []
  const order = strings(recordOf(configured).sort).map((field) => field.replace(/^-/, ''))
  const paths = [...new Set([...(published[name] ?? []).filter((path) => !DERIVED_MEMBERS.has(path)), ...order])]
  const readable = grants.readable(name)
  const withheld = readable
    ? paths.filter((path) => !covers(grants.fields(name), path))
    : paths.filter((path) => path !== 'id')
  const whole = !readable && confirmed === true
  const open = whole ? [] : withheld.filter((path) => !covers(names, path))
  const same = input.data === undefined ? 'pass the same data to definePreset() as to presetModuleConfig(), or ' : ''
  if (open.length > 0 && !readable) {
    sink.report({
      code: 'preset/data-collection-not-granted',
      message: `preset: shared/data.ts publishes ${open.join(', ')} of "${name}" under /_data/, although visitors have no public read of "${name}" (fix: ${same}set confirmPublic: true on ${name} in shared/data.ts when these fields may be public; or grant "${name}.read" in roles.anonymous, which opens every field roles.anonymousFields.${name} does not limit)`,
    })
  } else if (open.length > 0) {
    sink.report({
      code: 'preset/data-field-not-granted',
      message: `preset: shared/data.ts publishes ${open.join(', ')} of "${name}" under /_data/, although roles.anonymousFields.${name} does not grant them (fix: ${same}take them out of ${name} in shared/data.ts, or grant them; when they may be public in the data files only, name them there: confirmPublic: ${JSON.stringify([...names, ...open])})`,
    })
  }

  const media = fieldEntries(configured).filter(
    (field): field is string =>
      typeof field === 'string' &&
      referenceTargetOf(input.collections[name], field) === MEDIA &&
      declaredFieldType(input.collections[name], field) === 'ref',
  )
  const readableMedia = grants.readable(MEDIA)
  const missing = (published[MEDIA] ?? []).filter((path) => !readableMedia || !covers(grants.fields(MEDIA), path))
  const pictures = missing.length === 0 || whole ? [] : media.filter((field) => !covers(names, field))
  if (pictures.length > 0) {
    const why = readableMedia
      ? 'although roles.anonymousFields.media does not grant them'
      : 'although visitors have no public read of "media"'
    sink.report({
      code: 'preset/data-media-not-granted',
      message: `preset: shared/data.ts publishes ${pictures.join(', ')} of "${name}" under /_data/, and with it ${missing.join(', ')} of the file, ${why} (fix: ${same}take ${pictures.join(', ')} out of ${name} in shared/data.ts, or grant them; when they may be public in the data files only, name the field there: confirmPublic: ${JSON.stringify([...names, ...pictures])})`,
    })
  }

  const beyond = [
    ...withheld.filter((path) => !open.includes(path)),
    ...(missing.length === 0 ? [] : media.filter((field) => !pictures.includes(field) && !withheld.includes(field))),
  ]
  if (beyond.length > 0) {
    sink.note({
      code: 'preset/data-public-beyond-grants',
      message: `preset: anyone can read ${beyond.join(', ')} of "${name}" under /_data/, although visitors may not read them through the API; confirmPublic in shared/data.ts confirms it`,
    })
  }
  const idle =
    confirmed === true && readable
      ? [`the collection "${name}"`]
      : names.filter((path) => !beyond.some((other) => covers([path], other))).map((path) => `${path} of "${name}"`)
  if (idle.length > 0) {
    sink.warn({
      code: 'preset/data-confirm-unused',
      message: `preset: confirmPublic in shared/data.ts confirms ${idle.join(', ')} without need: visitors may read it through the API, or no data file has it`,
      hint: 'remove the entry, so that a grant withdrawn later is noticed',
    })
  }
}

/**
 * Checks the data files delivery-static is configured with against the rest of the preset: that something writes them,
 * that they follow the workflow and `where`, that no field carries content blocks or names a member it cannot hold, and that nothing is public there which visitors may not
 * read through the API, unless `confirmPublic` in `shared/data.ts` says so. A field list delivery-static refuses itself is left to its boot check.
 */
export function checkCollectionData(input: CollectionDataCheck, sink: PresetSink): void {
  const configured = configuredDataCollections(input.modules)
  const names = Object.keys(configured)
  const missing = Object.keys(input.data?.collections ?? {}).filter((name) => !Object.hasOwn(configured, name))
  if (missing.length > 0) {
    sink.report({
      code: 'preset/data-not-configured',
      message: `preset: definePreset() gets data files for ${missing.join(', ')}, but delivery-static writes none for them (fix: pass the same data to presetModuleConfig(), or list them in data.collections of a hand-written module list)`,
    })
  }
  if (names.length === 0) return
  if (!input.delivery) {
    sink.report({
      code: 'preset/data-without-delivery',
      message: `preset: delivery-static has data.collections for ${names.join(', ')}, but the "delivery" feature is off, so nothing writes or serves the data files (fix: add "delivery" to features, or remove data)`,
    })
    return
  }
  if (!input.served) {
    sink.report({
      code: 'preset/data-route-excluded',
      pipeline: DATA_FILE_PIPELINE,
      message: `preset: exclude names "${DATA_FILE_PIPELINE}", which answers the data files of ${names.join(', ')}, so the server renders a page that lists them without the entries and the export refuses it (fix: take "${DATA_FILE_PIPELINE}" out of exclude, answer the route with a pipeline of your own through overrides, or remove data from presetModuleConfig() and definePreset())`,
    })
  }
  const unchecked = names.filter((name) => !Object.hasOwn(input.data?.collections ?? {}, name))
  if (unchecked.length > 0) {
    sink.warn({
      code: 'preset/data-not-passed',
      message: `preset: delivery-static publishes data files of ${unchecked.join(', ')}, which definePreset() does not get, so where and confirmPublic in shared/data.ts are not checked for them`,
      hint: 'pass the same data to definePreset() as to presetModuleConfig(), or name them in shared/data.ts when a hand-written module list adds them',
    })
  }
  const published = publishedFields(input.modules, input.images)
  const grants = grantsOf(input.modules)
  for (const name of names) {
    checkLive(name, configured[name], input, sink)
    checkFields(name, configured[name], input, sink)
    if (published !== undefined) checkGrants(name, configured[name], published, grants, input, sink)
  }
  checkSearch(input, sink)
}
