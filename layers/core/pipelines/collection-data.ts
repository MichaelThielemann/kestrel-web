import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { CollectionData } from '../collection-data/index'
import type { Localized } from '../app/types/kestrel'
import type { WorkflowUi } from '../collections-ui/workflow'
import { resolveWorkflow } from '../collections-ui/workflow'
import { isRecord } from './module-config'
import { routedCollections } from './paths'
import type { CollectionModel } from './collections'

type ModuleList = readonly { use: string; config?: unknown }[]
type Labels = Readonly<Record<string, Localized>>

const DELIVERY_MODULE = '@michaelthielemann/kestrel-delivery-static'
const NO_LOCALE = 'und'

/** The object at `value`, or an empty one. */
export function recordOf(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

/** The `data.collections` of `delivery-static` in a module list; empty without data files. */
export function configuredDataCollections(modules: ModuleList | undefined): Record<string, unknown> {
  const entry = modules?.find((candidate) => candidate.use === DELIVERY_MODULE)
  return entry === undefined ? {} : recordOf(recordOf(recordOf(effectiveModuleConfig(entry)).data).collections)
}

/** Whether `delivery-static` in a module list writes data files. */
export function dataConfigured(modules: ModuleList | undefined): boolean {
  return Object.keys(configuredDataCollections(modules)).length > 0
}

/** What deriving the data files and the names of the site search reads besides `shared/data.ts`. */
export interface CollectionDataSources {
  /** The content types as `shared/model` declares them, with the project's own field types. */
  declared: Readonly<Record<string, CollectionModel>>
  collectionsUi: Readonly<Record<string, WorkflowUi>> | undefined
  /** The field and the live value of each collection the `workflow` feature runs. */
  workflowLive: Readonly<Record<string, { field: string; live: string }>>
}

/** The type a content model declares for a field; `undefined` for a field it does not have. */
export function declaredFieldType(model: CollectionModel | undefined, name: string): string | undefined {
  const field = model !== undefined && Object.hasOwn(model.fields, name) ? model.fields[name] : undefined
  if (typeof field === 'string') return field
  return isRecord(field) && typeof field.type === 'string' ? field.type : undefined
}

/** What a `ref` field refers to; `undefined` for any other field. */
export function referenceTargetOf(model: CollectionModel | undefined, name: string): string | undefined {
  const field = model !== undefined && Object.hasOwn(model.fields, name) ? model.fields[name] : undefined
  return isRecord(field) && field.type === 'ref' && typeof field.to === 'string' ? field.to : undefined
}

/** The field value every public entry of a collection has by its workflow; empty for a collection without one. */
export function workflowCondition(
  name: string,
  { declared, collectionsUi, workflowLive }: CollectionDataSources,
): Record<string, string> {
  const running = Object.hasOwn(workflowLive, name) ? workflowLive[name] : undefined
  if (running !== undefined) return { [running.field]: running.live }
  const model = Object.hasOwn(declared, name) ? declared[name] : undefined
  const workflow = model === undefined ? undefined : resolveWorkflow(name, model, collectionsUi?.[name])
  return workflow === undefined ? {} : { [workflow.field]: workflow.live }
}

function isDateRange(name: string, path: string, declared: CollectionDataSources['declared']): boolean {
  const [field = '', inner, ...deeper] = path.split('.')
  if (inner === undefined) return declaredFieldType(declared[name], field) === 'dateRange'
  const target = referenceTargetOf(declared[name], field)
  return target !== undefined && deeper.length === 0 && declaredFieldType(declared[target], inner) === 'dateRange'
}

/**
 * The `data` option of delivery-static for what `shared/data.ts` names: per collection the fields, what makes an entry
 * public (the live state of the collection's workflow and the conditions of `where`), the order and the limits. A
 * `dateRange` field stands for its `from` and `to`.
 */
export function deliveryDataConfig(data: CollectionData, sources: CollectionDataSources): Record<string, unknown> {
  const collections = Object.entries(data.collections).map(([name, own]): [string, Record<string, unknown>] => [
    name,
    {
      liveWhen: { ...workflowCondition(name, sources), ...own.where },
      fields: own.fields.flatMap((field) =>
        typeof field === 'string' && isDateRange(name, field, sources.declared)
          ? [`${field}.from`, `${field}.to`]
          : [field],
      ),
      ...(own.sort === undefined ? {} : { sort: [...own.sort] }),
      ...(own.itemsPerFile === undefined ? {} : { itemsPerFile: own.itemsPerFile }),
      ...(own.fallback === undefined ? {} : { fallback: own.fallback }),
    },
  ])
  return {
    ...(data.warnBytes === undefined ? {} : { warnBytes: data.warnBytes }),
    collections: Object.fromEntries(collections),
  }
}

function nameIn(label: Localized | undefined, locale: string): string | undefined {
  if (label === undefined || typeof label === 'string') return label
  const named = Object.hasOwn(label, locale) ? label[locale] : label[locale.split('-')[0] ?? locale]
  return named !== undefined && /\S/.test(named) ? named : undefined
}

function pluralOf(ui: WorkflowUi | undefined): Localized | undefined {
  const plural: unknown = isRecord(ui) && isRecord(ui.label) ? ui.label.plural : undefined
  if (typeof plural === 'string') return plural
  return isRecord(plural)
    ? Object.fromEntries(
        Object.entries(plural).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
      )
    : undefined
}

/** What {@link searchCollectionsConfig} derives the names and the sources of the site search from. */
export interface SearchCollectionsInput {
  types: Readonly<Record<string, CollectionModel>>
  locales: readonly string[] | undefined
  collectionsUi: Readonly<Record<string, WorkflowUi>> | undefined
  /** The names given in the preset's `search.labels`, for collections with pages. */
  labels: Labels | undefined
  data: CollectionData | undefined
}

function fail(what: string, fix: string): never {
  throw new Error(`presetModuleConfig: ${what} (fix: ${fix})`)
}

const quoted = (names: readonly string[]): string => names.map((name) => JSON.stringify(name)).join(', ')

/** Throws when `shared/data.ts` offers entries to a site search that is off. */
export function refuseSearchWhileOff(data: CollectionData | undefined): void {
  const offered = Object.entries(data?.collections ?? {})
    .filter(([, own]) => own.search !== undefined)
    .map(([name]) => name)
  if (offered.length === 0) return
  fail(
    `shared/data.ts offers ${quoted(offered)} to the site search, which is off, so visitors would never find the entries`,
    `set search: true in presetModuleConfig(), or remove search from ${offered.join(', ')} in shared/data.ts`,
  )
}

/**
 * The `search.collections` of delivery-static: every collection with pages by the name visitors read, and each one
 * `shared/data.ts` offers to the search with what is searched and where a hit leads. The name is the project's own, else the plural of
 * `collectionsUi`, in every language of the site; a language without one stops the start. Empty while there is only one
 * kind of hits, which nobody has to tell apart.
 */
export function searchCollectionsConfig({
  types,
  locales,
  collectionsUi,
  labels = {},
  data,
}: SearchCollectionsInput): Record<string, unknown> {
  const routed = routedCollections(types)
  const offered = Object.entries(data?.collections ?? {}).flatMap(([name, own]) =>
    own.search === undefined ? [] : [{ name, search: own.search }],
  )
  const paged = offered.map(({ name }) => name).filter((name) => routed.includes(name))
  if (paged.length > 0)
    fail(
      `shared/data.ts sets search for ${quoted(paged)}, whose pages are in the site search already`,
      'remove it there; the name visitors read is set in search.labels of presetModuleConfig()',
    )
  const unknown = Object.keys(labels).filter((name) => !routed.includes(name))
  if (unknown.length > 0)
    fail(
      `search.labels names ${quoted(unknown)}, which has no pages, so it names no hits`,
      'name collections with pages there; the name of any other is set in search.label in shared/data.ts',
    )
  if (routed.length + offered.length < 2 && Object.keys(labels).length === 0) return {}

  const nameless: string[] = []
  const named = (name: string, label: Localized | undefined): Record<string, string> => {
    const plural = pluralOf(collectionsUi?.[name])
    const languages = locales === undefined || locales.length === 0 ? [NO_LOCALE] : locales
    return Object.fromEntries(
      languages.flatMap((locale): [string, string][] => {
        const text = nameIn(label, locale) ?? nameIn(plural, locale)
        if (text !== undefined) return [[locale, text]]
        nameless.push(`${JSON.stringify(name)}${locale === NO_LOCALE ? '' : ` in ${JSON.stringify(locale)}`}`)
        return []
      }),
    )
  }
  const collections: Record<string, unknown> = {
    ...Object.fromEntries(routed.map((name) => [name, { label: named(name, labels[name]) }])),
    ...Object.fromEntries(
      offered.map(({ name, search: { label, ...source } }) => [name, { label: named(name, label), ...source }]),
    ),
  }
  if (nameless.length > 0) {
    if (collectionsUi === undefined) {
      fail(
        `the site search has no name visitors could read for ${nameless.join(', ')}, because presetModuleConfig() gets no collectionsUi`,
        'pass collectionsUi from shared/collections-ui.ts to presetModuleConfig(), as to definePreset(); a name that is not in its label.plural goes into search.labels, or into search.label in shared/data.ts for a collection without pages',
      )
    }
    fail(
      `the site search has no name visitors could read for ${nameless.join(', ')}`,
      `add the ${locales === undefined || locales.length === 0 ? 'name' : 'language'} to search.labels for a collection with pages, to search.label in shared/data.ts for one without, or to label.plural in shared/collections-ui.ts`,
    )
  }
  return collections
}
