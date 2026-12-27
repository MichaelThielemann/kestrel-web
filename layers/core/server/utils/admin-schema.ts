import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { BULK_MODULE, bulkActionsWith, bulkMediaActions, type BulkAction } from '../../pipelines/bulk'
import { anonymousHolds } from '../../pipelines/field-grants'
import { presencePipelineNames } from '../../pipelines/features/presence'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { ConfigDefaults, RunResult } from '@michaelthielemann/kestrel'
import type { AdminReports, AdminRobotsPolicy, AdminSchema } from '../../app/types/api'
import { envRobots, type EnvMap } from '../../config'
import type { AdminCollection, AdminTransition, Capability } from '../../app/types/kestrel'
import type { Feature, CollectionModel, CollectionVerb, WorkflowDefinitions } from '#kestrel/pipelines'
import { collectionVerbs, isRoutedCollection, transitionPipelineNames, workflowPipelineNames } from '#kestrel/pipelines'
import type { CollectionRouting, CollectionUi, ContentType, CustomFieldTypes } from '../../collections-ui'
import { serializeCollections } from '../../collections-ui'
import type { HttpTriggerEntry, PipelineVerdict } from './admin-capabilities'
import { buildCapabilities, isPipelineVerdict } from './admin-capabilities'
import { MEDIA_TRASH_MODULE, MEDIA_TRASH_PIPELINES, MEDIA_TRASH_RETENTION_KEY } from '../../pipelines/media-trash'
import { TRASH_RETENTION_KEY } from '../../pipelines/features/trash'
import { parsedConfigOf, valueOf } from '../../pipelines/module-config'
import { storesJson } from '../../body-schema'
import { hiddenBlockVerdicts, readsCollection } from '../../pipelines/hidden-blocks'
import type { HiddenBlockVerdict } from '../../pipelines/hidden-blocks'

export interface DescribedModel {
  locales?: string[]
  defaultLocale?: string
  types: Record<string, ContentType>
}

export interface AdminSchemaSources {
  model: DescribedModel
  collectionsUi: Record<string, CollectionUi>
  features: readonly Feature[]
  prefixPrimary: boolean
  /** The routed types of `site-default`, as {@link siteRoutesOf} reads them; none when absent. */
  siteRoutes?: Readonly<Record<string, SiteRoute>>
  locales: readonly string[]
  defaultLocale: string
  customTypes?: CustomFieldTypes
  /** The schemas the server checks the fields with (`fieldSchemasOf`), of which each field stored as `json` carries its own. */
  fieldSchemas?: Readonly<Record<string, Record<string, unknown>>>
  triggers: readonly HttpTriggerEntry[]
  access: Readonly<Record<string, PipelineVerdict>>
  /** The model as the preset composed it, which carries each collection's `mount` flag the stored model does not. */
  collections?: Readonly<Record<string, { kind: string; mount?: boolean }>>
  /** `site-default`'s `maxCascade`, reported to the admin for the mount picker. */
  maxCascade?: number | undefined
  /** `bulk-default`'s `maxEntries`, reported to the admin for selections over several pages. */
  bulkMaxEntries?: number | undefined
  /** `revisions-default`'s `keep`, reported to the admin for what it says about restoring a version. */
  revisionsKept?: number | undefined
  /** The retention of both trashes (`trashRetentionOf`), reported to the admin for the date in its delete dialogs. */
  trashRetention?: AdminSchema['trashRetention']
  /** Whether delivery-static writes llms-full.txt (`llmsFullOf`), so System → Delivery lists its export. */
  llmsFull?: boolean
  /** Whether delivery-static writes the search index files (`searchOf`), so System → Delivery lists their export. */
  search?: boolean
  /** Whether delivery-static writes data files (`dataOf`), so System → Delivery lists their export. */
  data?: boolean
  /** Whether delivery-static writes robots.txt (`robotsOf`), so System → Delivery names it with the index files. */
  robots?: boolean
  /** The policy robots.txt carries and where it comes from (`robotsPolicyOf`), so System → Delivery can name it. */
  robotsPolicy?: AdminRobotsPolicy | undefined
  /** Whether delivery-static writes sitemap.xml (`sitemapOf`), so System → Delivery names it with the index files. */
  sitemap?: boolean
  /** Which broken-links and broken-references reports leave out the rows of collections the caller may not report on (`reportScopesOf`). */
  reports?: AdminReports | undefined
  /** The expanded workflow definition of each collection under the `workflow` feature; without it no collection gets `transitions`. */
  workflows?: WorkflowDefinitions | undefined
  /** The collections that keep working copies, and whether applying one needs a second person. */
  workingCopies?: Record<string, { fourEyes: boolean }> | undefined
  /** The fields that data files fill from the default language, by collection name. */
  dataFallback?: Record<string, string[]> | undefined
  /** The permissions of a visitor without a session; without them no read is left out for a permission. */
  anonymous?: readonly string[] | undefined
  /** The booted pipelines with their step specs, from which each collection's `blocks.hideable` is derived; without them no collection is hideable. */
  pipelines?: readonly {
    name: string
    steps: readonly {
      spec: string
      description?: { query?: Record<string, unknown>; input?: Record<string, unknown>; reads?: readonly string[] }
    }[]
  }[]
}

function toCollectionModel(type: ContentType, mount: boolean): CollectionModel {
  return { kind: type.kind, fields: type.fields, ...(mount ? { mount: true } : {}) }
}

/** How `site-default` routes one type: the field that holds a document's address, and the slug it serves at a locale's root. */
export interface SiteRoute {
  slugField: string
  home?: string
}

function addressRules(
  fields: AdminCollection['fields'],
  type: ContentType | undefined,
  route: SiteRoute | undefined,
): Pick<AdminCollection, 'fields' | 'startPage'> {
  const startPage =
    route?.home === undefined || fields[route.slugField]?.type !== 'slug'
      ? undefined
      : { field: route.slugField, slug: route.home }
  const ruled = Object.entries(fields).map(([name, field]) => {
    if (field.type !== 'slug') return [name, field] as const
    const declared = type?.fields[name]
    const required =
      name !== startPage?.field && (field.required || (typeof declared === 'object' && declared.required === true))
    return [name, { ...field, required }] as const
  })
  return { fields: Object.fromEntries(ruled), ...(startPage === undefined ? {} : { startPage }) }
}

function checkedFields(
  name: string,
  fields: AdminCollection['fields'],
  type: ContentType | undefined,
  schemas: NonNullable<AdminSchemaSources['fieldSchemas']>,
): AdminCollection['fields'] {
  return Object.fromEntries(
    Object.entries(fields).map(([key, field]) => {
      const schema = storesJson(type?.fields[key]) ? schemas[`${name}.${key}`] : undefined
      return [key, schema === undefined ? field : { ...field, schema }]
    }),
  )
}

function blockFlags(
  blocks: AdminCollection['blocks'],
  verdict: HiddenBlockVerdict | undefined,
): Partial<Pick<AdminCollection, 'blocks'>> {
  return verdict?.hideable === true ? { blocks: { ...blocks, hideable: true } } : {}
}

/** The smallest `limit` maximum a pipeline's steps declare in their query schemas, by pipeline name; a pipeline whose steps declare none is left out. */
export function listLimitsOf(pipelines: NonNullable<AdminSchemaSources['pipelines']>): Record<string, number> {
  const limits: Record<string, number> = {}
  for (const pipeline of pipelines) {
    for (const step of pipeline.steps) {
      const limit = step.description?.query?.limit
      const maximum = isRecord(limit) ? limit.maximum : undefined
      if (typeof maximum !== 'number' || !Number.isInteger(maximum) || maximum < 1) continue
      limits[pipeline.name] = Math.min(limits[pipeline.name] ?? maximum, maximum)
    }
  }
  return limits
}

/** Whether a step of the booted `updateMedia` names `textOrigin` among the properties of its input, so a request that carries one is accepted. */
export function acceptsMediaTextOrigin(pipelines: NonNullable<AdminSchemaSources['pipelines']>): boolean {
  const update = pipelines.find((pipeline) => pipeline.name === 'updateMedia')
  return (
    update?.steps.some((step) => {
      const properties = step.description?.input?.properties
      return isRecord(properties) && 'textOrigin' in properties
    }) ?? false
  )
}

/** Whether static delivery goes on showing a moved page at its old address until the page is delivered at the new one: no booted pipeline writes redirects.json, or each reads which pages are delivered. */
export function movedPagesKeepAddress(pipelines: NonNullable<AdminSchemaSources['pipelines']>): boolean {
  const writes = pipelines.flatMap((pipeline) => pipeline.steps.filter((step) => step.spec === 'redirects.export'))
  return writes.every(
    (step) =>
      step.description?.reads?.some((field) => field === 'deliveredPaths' || field === 'deliveredPaths?') ?? false,
  )
}

function workflowPipelines(workflows: WorkflowDefinitions | undefined): string[] {
  return Object.entries(workflows ?? {}).flatMap(([collection, definition]) => [
    workflowPipelineNames(collection).status,
    workflowPipelineNames(collection).history,
    ...Object.keys(definition.transitions).flatMap((transition) => {
      const names = transitionPipelineNames(collection, transition)
      return [names.run, names.schedule, names.unschedule]
    }),
  ])
}

function transitionsOf(
  collection: string,
  workflows: WorkflowDefinitions | undefined,
  actions: readonly BulkAction[],
  of: (pipeline: string) => Capability | undefined,
): Pick<AdminCollection, 'transitions' | 'workflowStatus' | 'workflowHistory'> {
  const definition = workflows?.[collection]
  if (definition === undefined) return {}
  const names = workflowPipelineNames(collection)
  const status = of(names.status)
  const history = of(names.history)
  const transitions = Object.entries(definition.transitions).map(([name, transition]): AdminTransition => {
    const pipelines = transitionPipelineNames(collection, name)
    const run = of(pipelines.run)
    const schedule = transition.schedulable ? of(pipelines.schedule) : undefined
    const unschedule = transition.schedulable ? of(pipelines.unschedule) : undefined
    const start = actions.find((action) => action.collection === collection && action.transition === name)?.start
    const bulk = start === undefined ? undefined : of(start)
    return {
      name,
      from: [...transition.from],
      to: transition.to,
      comment: transition.comment,
      ...(run === undefined ? {} : { run }),
      ...(schedule === undefined ? {} : { schedule }),
      ...(unschedule === undefined ? {} : { unschedule }),
      ...(bulk === undefined ? {} : { bulk }),
    }
  })
  return {
    transitions,
    ...(status === undefined ? {} : { workflowStatus: status }),
    ...(history === undefined ? {} : { workflowHistory: history }),
  }
}

function startRoutes(
  actions: readonly BulkAction[],
  of: (pipeline: string) => Capability | undefined,
): Record<string, Capability> | undefined {
  const routes = actions.flatMap(({ action, start }) => {
    const route = of(start)
    return route === undefined ? [] : [[action, route] as const]
  })
  return routes.length === 0 ? undefined : Object.fromEntries(routes)
}

const LOGIN_STEP = 'authn.require'
const PERMISSION_STEP = 'authz.require:'
const AUTHZ_ROLES_MODULE = '@michaelthielemann/kestrel-authz-roles'

function visitorMayRun(steps: readonly string[], anonymous: readonly string[] | undefined): boolean {
  return steps.every((step) => {
    if (step.startsWith(LOGIN_STEP)) return false
    return (
      anonymous === undefined ||
      !step.startsWith(PERMISSION_STEP) ||
      anonymousHolds(anonymous, step.slice(PERMISSION_STEP.length))
    )
  })
}

const asksForFallback = (step: string): boolean => step.split('?')[1]?.split('&').includes('fallback=true') === true

function publicFallbackOf(
  booted: Record<string, readonly string[]>,
  anonymous: readonly string[] | undefined,
  filled: string[] | undefined,
  collection: string,
): Pick<AdminCollection, 'publicFallback'> {
  const readsFill = Object.values(booted).some(
    (steps) =>
      visitorMayRun(steps, anonymous) &&
      steps.some((step) => readsCollection(step, collection) && asksForFallback(step)),
  )
  if (readsFill) return { publicFallback: true }
  return filled === undefined ? {} : { publicFallback: filled }
}

function bulkOf(
  collection: string,
  actions: readonly BulkAction[],
  of: (pipeline: string) => Capability | undefined,
): Pick<AdminCollection, 'bulk'> {
  const bulk = startRoutes(
    actions.filter((action) => action.collection === collection && action.transition === undefined),
    of,
  )
  return bulk === undefined ? {} : { bulk }
}

export function buildAdminSchema({
  model,
  collectionsUi,
  features,
  prefixPrimary,
  siteRoutes = {},
  locales,
  defaultLocale,
  customTypes,
  fieldSchemas = {},
  triggers,
  access,
  collections: declared,
  maxCascade,
  bulkMaxEntries,
  revisionsKept,
  trashRetention,
  llmsFull,
  search,
  data,
  robots,
  robotsPolicy,
  sitemap,
  reports,
  pipelines,
  workflows,
  workingCopies,
  dataFallback,
  anonymous,
}: AdminSchemaSources): AdminSchema {
  const verbs: Record<string, Partial<Record<CollectionVerb, string>>> = {}
  const routing: Record<string, CollectionRouting> = {}
  const models: Record<string, CollectionModel> = {}
  for (const name of Object.keys(model.types)) {
    const type = model.types[name]
    if (type === undefined) continue
    const collection = toCollectionModel(type, declared?.[name]?.mount === true)
    models[name] = collection
    verbs[name] = collectionVerbs(name, collection, collectionsUi[name], customTypes?.[name], true)
    const publishStatusPipeline = verbs[name]?.publishStatus
    const published =
      publishStatusPipeline !== undefined && triggers.some((trigger) => trigger.pipeline === publishStatusPipeline)
    routing[name] = { routed: isRoutedCollection(name, collection), published }
  }

  const actions = bulkActionsWith(workflows ?? {}, models, collectionsUi, features.includes('trash'))
  const mediaTrash = triggers.some((trigger) => trigger.pipeline === MEDIA_TRASH_PIPELINES.trash)
  const mediaActions = bulkMediaActions(mediaTrash)
  const serialized = serializeCollections(model.types, collectionsUi, routing, customTypes ?? {})
  const capabilities = buildCapabilities({
    triggers,
    access,
    verbs,
    limits: listLimitsOf(pipelines ?? []),
    claimed: [...workflowPipelines(workflows), ...[...actions, ...mediaActions].map((action) => action.start)],
  })
  const booted = Object.fromEntries(
    (pipelines ?? []).map((pipeline) => [pipeline.name, pipeline.steps.map((step) => step.spec)]),
  )
  const verdicts = pipelines === undefined ? {} : hiddenBlockVerdicts(booted, { collections: models, collectionsUi })
  const mediaBulk = startRoutes(mediaActions, capabilities.of)
  const collections: AdminCollection[] = serialized.map((collection) => ({
    ...collection,
    ...addressRules(
      checkedFields(collection.name, collection.fields, model.types[collection.name], fieldSchemas),
      model.types[collection.name],
      siteRoutes[collection.name],
    ),
    ...blockFlags(collection.blocks, verdicts[collection.name]),
    capabilities: capabilities.collections[collection.name] ?? {},
    ...(collection.mode === 'single' && verbs[collection.name]?.getAny !== undefined
      ? { editorRead: true as const }
      : {}),
    ...publicFallbackOf(booted, anonymous, dataFallback?.[collection.name], collection.name),
    ...transitionsOf(collection.name, workflows, actions, capabilities.of),
    ...(workingCopies?.[collection.name] === undefined ? {} : { workingCopy: workingCopies[collection.name] }),
    ...bulkOf(collection.name, actions, capabilities.of),
  }))

  return {
    locales: { all: [...(model.locales ?? locales)], primary: model.defaultLocale ?? defaultLocale, prefixPrimary },
    collections,
    features: [...features],
    capabilities: capabilities.global,
    ...(maxCascade === undefined ? {} : { maxCascade }),
    ...(bulkMaxEntries === undefined ? {} : { bulkMaxEntries }),
    ...(revisionsKept === undefined ? {} : { revisionsKept }),
    ...(trashRetention === undefined ? {} : { trashRetention }),
    ...(mediaTrash ? { mediaTrash: true } : {}),
    ...(mediaBulk === undefined ? {} : { mediaBulk }),
    ...(acceptsMediaTextOrigin(pipelines ?? []) ? { mediaTextOrigin: true } : {}),
    ...(pipelines !== undefined && movedPagesKeepAddress(pipelines) ? { keepsPreviousAddress: true } : {}),
    ...([...Object.keys(model.types), 'redirects'].some((name) =>
      triggers.some((trigger) => trigger.pipeline === presencePipelineNames(name).peek),
    )
      ? { presenceInLists: true }
      : {}),
    ...(llmsFull === true ? { llmsFull: true } : {}),
    ...(search === true ? { search: true } : {}),
    ...(data === true ? { data: true } : {}),
    ...(robots === true ? { robots: true } : {}),
    ...(robotsPolicy === undefined ? {} : { robotsPolicy }),
    ...(sitemap === true ? { sitemap: true } : {}),
    ...(reports === undefined ? {} : { reports }),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPipelineAccess(value: unknown): value is Record<string, PipelineVerdict> {
  return isRecord(value) && Object.values(value).every(isPipelineVerdict)
}

export type SchemaSourcesWithoutRunFields = Omit<AdminSchemaSources, 'model' | 'triggers' | 'access'>

export interface SchemaRunSources extends SchemaSourcesWithoutRunFields {
  triggers: readonly HttpTriggerEntry[]
}

/**
 * Turns the `adminSchemaModel` pipeline's run into the admin schema, or an error body when the run
 * did not end with `authz.describePipelineAccess`: a preset override dropped the step, or replaced
 * `ctx.result` with something that is not an object.
 */
export function schemaFromRun(
  run: RunResult,
  sources: SchemaRunSources,
): { status: 200; body: AdminSchema } | { status: 500; body: { error: string; code: string; retryable: boolean } } {
  const result: unknown = run.result
  const pipelineAccess = isRecord(result) ? result.pipelineAccess : undefined
  if (!isPipelineAccess(pipelineAccess)) {
    return {
      status: 500,
      body: {
        error:
          'adminSchemaModel: result.pipelineAccess missing – the pipeline must end with authz.describePipelineAccess',
        code: 'INTERNAL',
        retryable: false,
      },
    }
  }
  const model = boundaryCast<DescribedModel>(result, 'json')
  return { status: 200, body: buildAdminSchema({ ...sources, model, access: pipelineAccess }) }
}

const SITE_MODULE = '@michaelthielemann/kestrel-site-default'

/** The routed types of `site-default` in a module list, each with its slug field and, when the route names one, its start page slug. */
export function siteRoutesOf(modules: readonly { use: string; config?: unknown }[]): Record<string, SiteRoute> {
  const routes = parsedConfigOf(modules, SITE_MODULE)?.parsed?.routes
  if (!isRecord(routes)) return {}
  return Object.fromEntries(
    Object.entries(routes).flatMap(([type, route]) => {
      if (!isRecord(route) || typeof route.slugField !== 'string') return []
      return [[type, { slugField: route.slugField, ...(typeof route.home === 'string' ? { home: route.home } : {}) }]]
    }),
  )
}

/** `site-default`'s `maxCascade` in a module list, its schema's default when routes are configured without it, `undefined` without routes or when the config does not parse and names none. */
export function maxCascadeOf(modules: readonly { use: string; config?: unknown }[]): number | undefined {
  const config = parsedConfigOf(modules, SITE_MODULE)
  if (config === undefined) return undefined
  const routes = valueOf(config, 'routes')
  if (!isRecord(routes) || Object.keys(routes).length === 0) return undefined
  const maxCascade = valueOf(config, 'maxCascade')
  return typeof maxCascade === 'number' ? maxCascade : undefined
}

/** `bulk-default`'s `maxEntries` in a module list, its schema's default when the config names none; `undefined` without the module. */
export function bulkMaxEntriesOf(modules: readonly { use: string; config?: unknown }[]): number | undefined {
  const config = parsedConfigOf(modules, BULK_MODULE)
  const maxEntries = config === undefined ? undefined : valueOf(config, 'maxEntries')
  return typeof maxEntries === 'number' ? maxEntries : undefined
}

const REVISIONS_MODULE = '@michaelthielemann/kestrel-revisions-default'

/** `revisions-default`'s `keep` in a module list, its schema's default when the config names none; `undefined` without the module. */
export function revisionsKeptOf(modules: readonly { use: string; config?: unknown }[]): number | undefined {
  const config = parsedConfigOf(modules, REVISIONS_MODULE)
  const keep = config === undefined ? undefined : valueOf(config, 'keep')
  return typeof keep === 'number' ? keep : undefined
}

const CONTENT_DEFAULT_MODULE = '@michaelthielemann/kestrel-content-default'

/** The days a deleted entry and a deleted file stay in the trash, `trashRetentionDays` of `content-default` and `media-default`; without the trash the part is absent, without either `undefined`. */
export function trashRetentionOf(modules: readonly { use: string; config?: unknown }[]): AdminSchema['trashRetention'] {
  const daysOf = (use: string, key: string): number | undefined => {
    const entry = modules.find((candidate) => candidate.use === use)
    const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
    const days = isRecord(config) ? config[key] : undefined
    return typeof days === 'number' ? days : undefined
  }
  const [entries, files] = [
    daysOf(CONTENT_DEFAULT_MODULE, TRASH_RETENTION_KEY),
    daysOf(MEDIA_TRASH_MODULE, MEDIA_TRASH_RETENTION_KEY),
  ]
  return entries === undefined && files === undefined
    ? undefined
    : { ...(entries === undefined ? {} : { entries }), ...(files === undefined ? {} : { files }) }
}

const DELIVERY_STATIC_MODULE = '@michaelthielemann/kestrel-delivery-static'

function deliveryConfig(modules: readonly { use: string; config?: unknown }[]): Record<string, unknown> | undefined {
  const entry = modules.find((candidate) => candidate.use === DELIVERY_STATIC_MODULE)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return isRecord(config) ? config : undefined
}

/** The permissions a module list gives a visitor without a session: `authz-roles`' `anonymous`; `undefined` where another module decides. */
export function anonymousOf(modules: readonly { use: string; config?: unknown }[]): string[] | undefined {
  const entry = modules.find((candidate) => candidate.use === AUTHZ_ROLES_MODULE)
  if (entry === undefined) return undefined
  const config = effectiveModuleConfig(entry)
  const granted = isRecord(config) ? config.anonymous : undefined
  return Array.isArray(granted)
    ? granted.filter((permission): permission is string => typeof permission === 'string')
    : []
}

/** The fields that `delivery-static`'s data files fill from the default language, by collection name. */
export function dataFallbackOf(modules: readonly { use: string; config?: unknown }[]): Record<string, string[]> {
  const data = deliveryConfig(modules)?.data
  const collections = isRecord(data) ? data.collections : undefined
  if (!isRecord(collections)) return {}
  return Object.fromEntries(
    Object.entries(collections).flatMap(([name, own]) => {
      if (!isRecord(own) || own.fallback !== true || !Array.isArray(own.fields)) return []
      const fields = own.fields.flatMap((entry: unknown) => {
        const path: unknown = isRecord(entry) ? entry.whole : entry
        return typeof path === 'string' ? [path.split(/[.[]/)[0] ?? path] : []
      })
      return [[name, [...new Set(fields)]]]
    }),
  )
}

/** Whether `delivery-static` in a module list writes llms-full.txt: its `llms.full`, which is off by default. */
export function llmsFullOf(modules: readonly { use: string; config?: unknown }[]): boolean {
  const config = deliveryConfig(modules)
  return config !== undefined && isRecord(config.llms) && config.llms.full === true
}

export { searchConfigured as searchOf } from '../../pipelines/features/delivery'
export { dataConfigured as dataOf } from '../../pipelines/collection-data'

/** Whether `delivery-static` in a module list writes robots.txt: always, unless its `robots` is `false`. */
export function robotsOf(modules: readonly { use: string; config?: unknown }[]): boolean {
  const config = deliveryConfig(modules)
  return config !== undefined && config.robots !== false
}

function policyIn(value: unknown): 'allow' | 'disallow' | undefined {
  if (!isRecord(value) || !isRecord(value.robots)) return undefined
  const { policy } = value.robots
  return policy === 'allow' || policy === 'disallow' ? policy : undefined
}

function envPolicy(env: EnvMap): 'allow' | 'disallow' | undefined {
  try {
    return envRobots(env).policy
  } catch {
    return undefined
  }
}

/**
 * The policy `delivery-static` in a module list writes to robots.txt and where it comes from, `undefined` when it writes none.
 * A policy in `config` is the project's own (`config`), unless it equals what `KESTREL_ROBOTS_POLICY` names, as in a project
 * that passes `robots: envRobots()` (`env`); one the preset derived (`defaults`) comes from `KESTREL_ROBOTS_POLICY` when `env`
 * sets it, else from the preset's fallback (`default`). An entry with no policy in either layer follows the module's
 * rule: `allow` when `env.NODE_ENV` is `production`, else `disallow`. `env` is the running process's environment, since the
 * server bundle fixes `process.env.NODE_ENV` and only a read from the map sees the real value.
 */
export function robotsPolicyOf(
  modules: readonly { use: string; config?: unknown; defaults?: ConfigDefaults }[],
  env: EnvMap,
): AdminRobotsPolicy | undefined {
  const entry = modules.find((candidate) => candidate.use === DELIVERY_STATIC_MODULE)
  if (entry === undefined || !robotsOf(modules)) return undefined
  const fromEnv = envPolicy(env)
  const own = policyIn(entry.config)
  if (own !== undefined) return { policy: own, source: own === fromEnv ? 'env' : 'config' }
  const effective = policyIn(effectiveModuleConfig(entry))
  if (effective !== undefined) return { policy: effective, source: fromEnv === undefined ? 'default' : 'env' }
  return { policy: env.NODE_ENV === 'production' ? 'allow' : 'disallow', source: 'default' }
}

/** Whether `delivery-static` in a module list writes sitemap.xml: with a `siteUrl`, unless its `sitemap` is `false`. */
export function sitemapOf(modules: readonly { use: string; config?: unknown }[]): boolean {
  const config = deliveryConfig(modules)
  return config !== undefined && config.sitemap !== false && typeof config.siteUrl === 'string' && config.siteUrl !== ''
}
