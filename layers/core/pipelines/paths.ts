import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../module-registry'
import type { WorkflowUi } from '../collections-ui/workflow'
import { ADDRESS_FIELD, isRoutedCollection } from './capabilities'
import type { PresetEntry } from './compose'
import { resolveWorkflow } from '../collections-ui/workflow'
import type { CollectionModel } from './collections'
import { routedPipelineNames } from './delivery-names'
import { isRecord, parsedConfigOf, valueOf } from './module-config'

export const SITE_DEFAULT_MODULE = '@michaelthielemann/kestrel-site-default'

/** The options `modules` give `site-default` for the route of `collection`; `undefined` without any. */
export function routeOptions(
  modules: readonly { use: string; config?: unknown }[],
  collection: string,
): Record<string, unknown> | undefined {
  const config = parsedConfigOf(modules, SITE_DEFAULT_MODULE)
  const routes = config === undefined ? undefined : valueOf(config, 'routes')
  const route = isRecord(routes) ? routes[collection] : undefined
  return isRecord(route) ? route : undefined
}

/**
 * The argument with which a restore from the trash judges the public address of `name` too: none for a collection without
 * one, or whose route has `requireTranslatedFields: false`, where an empty field keeps no language offline.
 */
export function addressArguments(
  name: string,
  model: CollectionModel,
  modules: readonly { use: string; config?: unknown }[],
): string[] {
  return isRoutedCollection(name, model) && routeOptions(modules, name)?.requireTranslatedFields !== false
    ? [`address=${ADDRESS_FIELD}`]
    : []
}

/** The pipelines the preset composes around `site-default`'s path index, by role. */
export const PATH_PIPELINES = {
  preview: 'previewPagePath',
  tree: 'pageTree',
  rebuild: 'rebuildPaths',
  resume: 'resumePaths',
  rebuildAfterMigrations: 'rebuildPathsAfterMigrations',
  movedRedirects: 'pathsMovedRedirects',
  refreshRedirects: 'refreshRedirects',
  movedDelivery: 'pathsMovedDelivery',
  listAutoRedirects: 'listAutoRedirects',
  removeAutoRedirect: 'removeAutoRedirect',
} as const

/** The name of `pages`' parent field: a non-localized `ref` to `pages` called `parent`. `undefined` without one. */
export function parentFieldOf(name: string, model: { fields: Record<string, unknown> }): string | undefined {
  if (name !== 'pages') return undefined
  const field = model.fields.parent
  if (typeof field !== 'object' || field === null) return undefined
  const ref = 'type' in field && field.type === 'ref' && 'to' in field && field.to === name
  const localized = 'localized' in field && field.localized === true
  return ref && !localized ? 'parent' : undefined
}

/** The event `site-default` raises after a run changed public paths. */
export const PATHS_MOVED_EVENT = 'site.pathsMoved'

function rebuildSteps(): PresetEntry<PresetStep>[] {
  return ['site.planRebuild', { atomic: ['site.applyRebuild'] }, 'site.announcePaths']
}

/** The path pipelines every preset with a `pages` collection composes, whatever its features; the page tree only when pages have a parent field. */
export function pathPipelines(pages: { fields: Record<string, unknown> }): Record<string, PresetEntry<PresetStep>[]> {
  return {
    ...(parentFieldOf('pages', pages) === undefined
      ? {}
      : { [PATH_PIPELINES.tree]: ['authn.requireUser', 'authz.require:pages.manage', 'site.readTree:pages'] }),
    [PATH_PIPELINES.preview]: ['authn.requireUser', 'authz.require:pages.write', 'site.previewPath:pages'],
    [PATH_PIPELINES.rebuild]: ['authn.requireUser', 'authz.require:system.manage', ...rebuildSteps()],
    [PATH_PIPELINES.resume]: ['site.resumePaths'],
  }
}

/** The pipeline the `migrations` feature adds: a rebuild of the path index after migrations wrote content directly. */
export function rebuildAfterMigrationsPipeline(): Record<string, PresetEntry<PresetStep>[]> {
  return { [PATH_PIPELINES.rebuildAfterMigrations]: [...rebuildSteps()] }
}

export const REBUILD_AFTER_MIGRATIONS_TRIGGER: TriggerConfig = {
  event: 'migrations.applied',
  pipeline: PATH_PIPELINES.rebuildAfterMigrations,
}

export { MOUNTS_FIELD } from '../mount-path'

/** The routed collections: `pages` and every mounted collection, in model order. */
export function routedCollections(collections: Record<string, CollectionModel>): string[] {
  return Object.entries(collections)
    .filter(([name, model]) => isRoutedCollection(name, model))
    .map(([name]) => name)
}

/** The collections declaring `mount: true`, in model order. */
export function mountedCollections(collections: Record<string, CollectionModel>): string[] {
  return routedCollections(collections).filter((name) => name !== 'pages')
}

/** The rules a routed collection's public resolve runs with: its workflow's live status, or none without a workflow. */
export function resolveRules(name: string, model: CollectionModel, ui?: WorkflowUi): string {
  const workflow = resolveWorkflow(name, model, ui)
  return workflow === undefined ? '' : `${encodeURIComponent(workflow.field)}=${encodeURIComponent(workflow.live)}`
}

/** The rules a public read's `site.resolveLinks` runs with: `rules`, plus `prefixPrimary=true` when site-default prefixes the default locale, so links take the form of `_paths` and the exported paths. */
export function linkRules(rules: string, prefixPrimary: boolean | undefined): string {
  return prefixPrimary === true ? joined(rules, 'prefixPrimary=true') : rules
}

const joined = (...rules: string[]): string => rules.filter((rule) => rule !== '').join('&')

const withRules = <S extends string>(step: S, rules: string): S | `${S}?${string}` =>
  rules === '' ? step : `${step}?${rules}`

/** The preview and public resolve pipelines of every mounted collection. */
export function mountedPipelines(
  collections: Record<string, CollectionModel>,
  ui?: Record<string, WorkflowUi>,
  prefixPrimary?: boolean,
): Record<string, PresetEntry<PresetStep>[]> {
  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {}
  for (const name of mountedCollections(collections)) {
    const model = collections[name]
    if (model === undefined) continue
    const names = routedPipelineNames(name)
    const rules = resolveRules(name, model, ui?.[name])
    pipelines[names.preview] = ['authn.requireUser', `authz.require:${name}.write`, `site.previewPath:${name}`]
    pipelines[names.resolve] = [
      'authn.identifyUser',
      `authz.require:${name}.read`,
      withRules(`site.resolve:${name}`, rules),
      withRules(`site.resolveLinks:${name}`, linkRules(rules, prefixPrimary)),
    ]
  }
  return pipelines
}

/** The HTTP triggers of a mounted collection's preview and public resolve. */
export function mountedTriggers(name: string): TriggerConfig[] {
  const names = routedPipelineNames(name)
  return [
    { http: `POST /admin/${name}/path-preview`, pipeline: names.preview },
    { http: `GET /routes/${name}/*path`, pipeline: names.resolve },
  ]
}

/** The rules `resolvePage`'s site steps run with: the home slug and the pages workflow's live status. */
export function pageRules(
  homeSlug: string,
  collections: Record<string, CollectionModel>,
  ui?: Record<string, WorkflowUi>,
): string {
  const pages = collections.pages
  return joined(`home=${homeSlug}`, pages === undefined ? '' : resolveRules('pages', pages, ui?.pages))
}
