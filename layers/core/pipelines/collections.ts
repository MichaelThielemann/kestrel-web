import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { hasBodySchema } from '../body-schema'
import type { PresetStep } from '../module-registry'
import { resolveWorkflow } from '../collections-ui/workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import { isRoutedCollection } from './capabilities'
import { mountedTriggers } from './paths'
import type { CollectionVerb, MultiVerb, SingleVerb } from './capabilities'
import type { PresetEntry } from './compose'
import { expectSentStep } from './precondition'
import type { HtmlFields } from '../field-types'

export interface CollectionModel {
  kind: 'single' | 'multi'
  fields: Record<string, unknown>
  /** A multi collection whose documents live under the page `settings.mounts` assigns to it, or at the top level without one. */
  mount?: boolean
  /** The secondary indexes `content-default` builds for the collection, as lists of field names. */
  indexes?: readonly (readonly string[])[]
  /** The rule `content-default` enforces on a write: a localized status field set to `equals` needs every required localized field of the locale. */
  completeWhen?: { field: string; equals: string }
}

const HARDCODED_COLLECTIONS = new Set(['settings', 'redirects'])

interface CollectionNames {
  plural: string
  singular: string
  event: string
}

const NAME_OVERRIDES: Record<string, CollectionNames> = {
  pages: { plural: 'Pages', singular: 'Page', event: 'page' },
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export function uncapitalize(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1)
}

export function collectionNames(name: string): CollectionNames {
  const override = NAME_OVERRIDES[name]
  if (override) return override
  const pascal = capitalize(name)
  return { plural: pascal, singular: pascal, event: name }
}

export function isGenericCollection(name: string): boolean {
  return !HARDCODED_COLLECTIONS.has(name)
}

/** The step of a collection's admin list, which also answers the entries of given ids (`id[in]=a,b`). */
export function adminListStep(name: string): PresetStep {
  return `content.list:${name}?filter=id`
}

export function hasLocalizedField(model: CollectionModel): boolean {
  return Object.values(model.fields).some(
    (field) => typeof field === 'object' && field !== null && (field as { localized?: unknown }).localized === true,
  )
}

const PAGE_LIKE_FIELDS = ['slug', 'status', 'body']

/** Whether a collection has the shape `deliveryTypes()` exports: a multi collection carrying `slug`, `status` and `body`. Its slug reaches a top-level URL through `resolvePage`, delivery or not, so its value is checked against the server's reserved path segments. */
export function isPageLikeCollection(name: string, model: CollectionModel): boolean {
  return isGenericCollection(name) && model.kind === 'multi' && PAGE_LIKE_FIELDS.every((field) => field in model.fields)
}

/** Whether the preset checks a collection's slug against the server's reserved path segments: a page-like collection whose paths `site-default` does not own. `site-default` rejects a reserved path of a routed collection itself, on the full path. */
export function hasSlugValueSchema(name: string, model: CollectionModel): boolean {
  return isPageLikeCollection(name, model) && !isRoutedCollection(name, model)
}

export interface PublicCollectionStep {
  pipeline: string
  step: string
  base: string
}

export function statusQueryFor(name: string, model: CollectionModel, ui?: WorkflowUi): string {
  const workflow = resolveWorkflow(name, model, ui)
  return workflow === undefined ? '' : `?${encodeURIComponent(workflow.field)}=${encodeURIComponent(workflow.live)}`
}

export function publicCollectionSteps(name: string, model: CollectionModel, ui?: WorkflowUi): PublicCollectionStep[] {
  const pipelines = collectionPipelines(name, model, ui)
  const query = statusQueryFor(name, model, ui)
  const steps: PublicCollectionStep[] = []
  if (pipelines.list)
    steps.push({ pipeline: pipelines.list.name, base: `content.list:${name}`, step: `content.list:${name}${query}` })
  if (pipelines.read)
    steps.push({ pipeline: pipelines.read.name, base: `content.get:${name}`, step: `content.get:${name}${query}` })
  if (pipelines.get)
    steps.push({ pipeline: pipelines.get.name, base: `content.get:${name}`, step: `content.get:${name}${query}` })
  return steps
}

export function customFieldChecks(
  name: string,
  customFields: Record<string, string> | undefined,
  html?: HtmlFields,
): PresetStep[] {
  const bySchema = new Set(html?.bySchema ?? [])
  return Object.keys(customFields ?? {})
    .sort()
    .flatMap((field): PresetStep[] => {
      const check: PresetStep = `validate.check:${name}.${field}`
      return bySchema.has(field) ? [check, `validate.sanitize:${name}.${field}`, check] : [check]
    })
}

/** The `validate.sanitizeHtml:<field>` step of every field in `html.whole`, in field order. */
export function htmlSanitizeSteps(html: HtmlFields | undefined): PresetStep[] {
  return (html?.whole ?? []).map((field): PresetStep => `validate.sanitizeHtml:${field}`)
}

/** One pipeline a collection composer names, keyed by verb elsewhere; not a pipeline definition on its own. */
export interface CollectionPipeline {
  name: string
  steps: PresetEntry<PresetStep>[]
}

/** Flattens a verb-keyed collection pipeline map into the plain `name -> steps` shape `mergePipelines` takes. */
export function pipelinesByName(
  pipelines: Partial<Record<CollectionVerb, CollectionPipeline>>,
): Record<string, PresetEntry<PresetStep>[]> {
  const result: Record<string, PresetEntry<PresetStep>[]> = {}
  for (const pipeline of Object.values(pipelines)) {
    if (pipeline !== undefined) result[pipeline.name] = pipeline.steps
  }
  return result
}

/** The parts of a `collectionsUi` entry the pipelines of a collection depend on. */
export type CollectionPipelineUi = WorkflowUi & { editor?: string }

/** The steps that check and sanitize the `body` of a collection before it is stored; none without a `body` or for one without a schema. */
export function bodySteps(
  name: string,
  model: CollectionModel | undefined,
  ui: CollectionPipelineUi | undefined,
): PresetStep[] {
  return model !== undefined && hasBodySchema(model, ui)
    ? [`validate.check:${name}.body`, `validate.sanitize:${name}.body`, `validate.check:${name}.body`]
    : []
}

export function multiCollectionPipelines(
  name: string,
  model: CollectionModel,
  ui?: CollectionPipelineUi,
  customFields?: Record<string, string>,
  html?: HtmlFields,
): Partial<Record<MultiVerb, CollectionPipeline>> {
  const { plural, singular, event } = collectionNames(name)
  const statusQuery = statusQueryFor(name, model, ui)
  const checkBody = bodySteps(name, model, ui)
  const htmlSteps = htmlSanitizeSteps(html)
  const slugSteps: PresetStep[] = hasSlugValueSchema(name, model) ? [`validate.check:${name}.slug`] : []
  const customSteps = customFieldChecks(name, customFields, html)
  const routed = isRoutedCollection(name, model)
  const write = (...steps: PresetStep[]): PresetEntry<PresetStep>[] =>
    routed ? [{ atomic: [...steps, `site.indexPath:${name}`] }, 'site.announcePaths'] : [{ atomic: steps }]
  const publicPaths: PresetStep[] = routed ? [`site.attachPaths:${name}?reachable`] : []
  const adminPaths: PresetStep[] = routed ? [`site.attachPaths:${name}`] : []
  const pipelines: Partial<Record<MultiVerb, CollectionPipeline>> = {
    list: {
      name: `list${plural}`,
      steps: ['authn.identifyUser', `authz.require:${name}.read`, `content.list:${name}${statusQuery}`, ...publicPaths],
    },
    listAll: {
      name: `listAll${plural}`,
      steps: ['authn.requireUser', `authz.require:${name}.manage`, adminListStep(name), ...adminPaths],
    },
    read: {
      name: `read${singular}`,
      steps: ['authn.identifyUser', `authz.require:${name}.read`, `content.get:${name}${statusQuery}`, ...publicPaths],
    },
    readAny: {
      name: `readAny${singular}`,
      steps: ['authn.requireUser', `authz.require:${name}.manage`, `content.get:${name}`, ...adminPaths],
    },
    create: {
      name: `create${singular}`,
      steps: [
        'authn.requireUser',
        `authz.require:${name}.write`,
        ...checkBody,
        ...htmlSteps,
        ...slugSteps,
        ...customSteps,
        ...write(`content.create:${name}`),
        `events.emit:${event}.created`,
      ],
    },
    update: {
      name: `update${singular}`,
      steps: [
        'authn.requireUser',
        `authz.require:${name}.write`,
        ...checkBody,
        ...htmlSteps,
        ...slugSteps,
        ...customSteps,
        ...write(`content.update:${name}`),
        `events.emit:${event}.updated`,
      ],
    },
    delete: {
      name: `delete${singular}`,
      steps: [
        'authn.requireUser',
        `authz.require:${name}.delete`,
        ...write(expectSentStep(name), `content.remove:${name}`),
        `events.emit:${event}.deleted`,
      ],
    },
  }
  if (hasLocalizedField(model)) {
    pipelines.translationState = {
      name: `read${singular}TranslationState`,
      steps: ['authn.requireUser', `authz.require:${name}.manage`, `content.translationState:${name}`],
    }
    pipelines.translationStates = {
      name: `list${plural}TranslationStates`,
      steps: ['authn.requireUser', `authz.require:${name}.manage`, `content.translationStates:${name}`],
    }
    pipelines.markTranslationCurrent = {
      name: `mark${singular}TranslationCurrent`,
      steps: ['authn.requireUser', `authz.require:${name}.write`, `content.markTranslationCurrent:${name}`],
    }
    pipelines.deleteTranslation = {
      name: `delete${singular}Translation`,
      steps: [
        'authn.requireUser',
        `authz.require:${name}.delete`,
        ...write(`content.removeTranslation:${name}`),
        `events.emit:${event}.translationRemoved`,
      ],
    }
  }
  return pipelines
}

/**
 * The read the editor loads a single collection from. It asks for the right to save, since a save replaces all this read
 * answered, and cuts the fields the caller's role does not see.
 */
export function singleEditorRead(name: string): PresetStep[] {
  return ['authn.requireUser', `authz.require:${name}.write`, `content.get:${name}`, `authz.fields:${name}?shape=item`]
}

export function singleCollectionPipelines(
  name: string,
  model: CollectionModel,
  ui?: CollectionPipelineUi,
  customFields?: Record<string, string>,
  html?: HtmlFields,
): Partial<Record<SingleVerb, CollectionPipeline>> {
  const { plural, event } = collectionNames(name)
  const statusQuery = statusQueryFor(name, model, ui)
  const pipelines: Partial<Record<SingleVerb, CollectionPipeline>> = {
    get: {
      name: `get${plural}`,
      steps: ['authn.identifyUser', `authz.require:${name}.read`, `content.get:${name}${statusQuery}`],
    },
    getAny: { name: `getAny${plural}`, steps: singleEditorRead(name) },
    set: {
      name: `set${plural}`,
      steps: [
        'authn.requireUser',
        `authz.require:${name}.write`,
        ...bodySteps(name, model, ui),
        ...htmlSanitizeSteps(html),
        ...customFieldChecks(name, customFields, html),
        { atomic: [`content.set:${name}`] },
        `events.emit:${event}.updated`,
      ],
    },
  }
  if (hasLocalizedField(model)) {
    pipelines.translationState = {
      name: `read${plural}TranslationState`,
      steps: ['authn.requireUser', `authz.require:${name}.manage`, `content.translationState:${name}`],
    }
    pipelines.markTranslationCurrent = {
      name: `mark${plural}TranslationCurrent`,
      steps: ['authn.requireUser', `authz.require:${name}.write`, `content.markTranslationCurrent:${name}`],
    }
  }
  return pipelines
}

export function collectionPipelines(
  name: string,
  model: CollectionModel,
  ui?: CollectionPipelineUi,
  customFields?: Record<string, string>,
  html?: HtmlFields,
): Partial<Record<CollectionVerb, CollectionPipeline>> {
  return model.kind === 'multi'
    ? multiCollectionPipelines(name, model, ui, customFields, html)
    : singleCollectionPipelines(name, model, ui, customFields, html)
}

export function multiCollectionTriggers(name: string, model: CollectionModel): TriggerConfig[] {
  const pipelines = multiCollectionPipelines(name, model)
  const triggers: TriggerConfig[] = []
  if (pipelines.list) triggers.push({ http: `GET /${name}`, pipeline: pipelines.list.name })
  if (pipelines.listAll) triggers.push({ http: `GET /admin/${name}`, pipeline: pipelines.listAll.name })
  if (pipelines.readAny) triggers.push({ http: `GET /admin/${name}/:id`, pipeline: pipelines.readAny.name })
  if (pipelines.read) triggers.push({ http: `GET /${name}/:id`, pipeline: pipelines.read.name })
  if (pipelines.create) triggers.push({ http: `POST /${name}`, pipeline: pipelines.create.name })
  if (pipelines.update) triggers.push({ http: `PATCH /${name}/:id`, pipeline: pipelines.update.name })
  if (pipelines.delete) triggers.push({ http: `DELETE /${name}/:id`, pipeline: pipelines.delete.name })
  if (pipelines.translationStates)
    triggers.push({ http: `GET /admin/translations/of/${name}`, pipeline: pipelines.translationStates.name })
  if (pipelines.translationState)
    triggers.push({ http: `GET /admin/translations/of/${name}/:id`, pipeline: pipelines.translationState.name })
  if (pipelines.markTranslationCurrent)
    triggers.push({
      http: `POST /admin/translations/of/${name}/:id/:locale/current`,
      pipeline: pipelines.markTranslationCurrent.name,
    })
  if (pipelines.deleteTranslation)
    triggers.push({ http: `DELETE /${name}/:id/translations/:locale`, pipeline: pipelines.deleteTranslation.name })
  return triggers
}

export function singleCollectionTriggers(name: string, model: CollectionModel, ui?: WorkflowUi): TriggerConfig[] {
  const pipelines = singleCollectionPipelines(name, model, ui)
  const triggers: TriggerConfig[] = []
  if (pipelines.get) triggers.push({ http: `GET /${name}`, pipeline: pipelines.get.name })
  if (pipelines.getAny) triggers.push({ http: `GET /admin/${name}`, pipeline: pipelines.getAny.name })
  if (pipelines.set) triggers.push({ http: `PUT /${name}`, pipeline: pipelines.set.name })
  if (pipelines.translationState)
    triggers.push({ http: `GET /admin/translations/of/${name}`, pipeline: pipelines.translationState.name })
  if (pipelines.markTranslationCurrent)
    triggers.push({
      http: `POST /admin/translations/of/${name}/:locale/current`,
      pipeline: pipelines.markTranslationCurrent.name,
    })
  return triggers
}

export function collectionTriggers(name: string, model: CollectionModel, ui?: WorkflowUi): TriggerConfig[] {
  return model.kind === 'multi' ? multiCollectionTriggers(name, model) : singleCollectionTriggers(name, model, ui)
}

export function insertCollectionTriggers(
  triggers: TriggerConfig[],
  collections: Record<string, CollectionModel>,
  collectionsUi?: Record<string, WorkflowUi>,
): TriggerConfig[] {
  const pagesModel = collections.pages
  const resolveIndex = triggers.findIndex((trigger) => 'http' in trigger && trigger.pipeline === 'resolvePage')
  let result = triggers
  if (pagesModel && resolveIndex !== -1) {
    result = [
      ...triggers.slice(0, resolveIndex + 1),
      ...multiCollectionTriggers('pages', pagesModel),
      ...triggers.slice(resolveIndex + 1),
    ]
  }
  const extra: TriggerConfig[] = []
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name) || name === 'pages') continue
    if (pagesModel && isRoutedCollection(name, model)) extra.push(...mountedTriggers(name))
    extra.push(...collectionTriggers(name, model, collectionsUi?.[name]))
  }
  return [...result, ...extra]
}

type Capitalized<S extends string> = S extends `${infer F}${infer R}` ? `${Uppercase<F>}${R}` : S

export type RevisionPipelineName<K extends string> =
  `${K}Revisions` | `${K}Revision` | `label${Capitalized<K>}Revision` | `restore${Capitalized<K>}Revision`

export type TrashPipelineName<K extends string> =
  | `list${Capitalized<K>}Trash`
  | `restore${Capitalized<K>}FromTrash`
  | `restore${Capitalized<K>}TranslationFromTrash`
  | `purge${Capitalized<K>}Trash`
  | `empty${Capitalized<K>}Trash`
export type WorkflowPipelineName<K extends string> =
  | `${Uncapitalize<Capitalized<K>>}Workflow`
  | `${Uncapitalize<Capitalized<K>>}WorkflowHistory`
  | `runScheduled${Capitalized<K>}Transition`
  | `inbox${Capitalized<K>}Missed`
  | `transition${Capitalized<K>}${string}`
  | `scheduleTransition${Capitalized<K>}${string}`
  | `unscheduleTransition${Capitalized<K>}${string}`

export type BulkPipelineName<K extends string> = `startBulk${Capitalized<K>}${string}`

export type PresencePipelineName<K extends string> =
  `touch${Capitalized<K>}Presence` | `leave${Capitalized<K>}Presence` | `peek${Capitalized<K>}Presence`

export type MultiCollectionPipelineName<K extends string> =
  | `list${Capitalized<K>}`
  | `listAll${Capitalized<K>}`
  | `read${Capitalized<K>}`
  | `readAny${Capitalized<K>}`
  | `create${Capitalized<K>}`
  | `update${Capitalized<K>}`
  | `delete${Capitalized<K>}`
  | `delete${Capitalized<K>}Translation`
  | `${K}Dependents`
  | `publish${Capitalized<K>}`
  | `unpublish${Capitalized<K>}`
  | `${K}PublishStatus`
  | `${K}Referrers`
  | `${K}ReferrersMany`
  | `preview${Capitalized<K>}Path`
  | `publishAll${Capitalized<K>}`
  | `rerender${Capitalized<K>}`
  | `resolve${Capitalized<K>}`
  | RevisionPipelineName<K>
  | WorkflowPipelineName<K>
  | PresencePipelineName<K>
  | TrashPipelineName<K>
  | BulkPipelineName<K>

export type SingleCollectionPipelineName<K extends string> =
  | `get${Capitalized<K>}`
  | `getAny${Capitalized<K>}`
  | `set${Capitalized<K>}`
  | `${K}Dependents`
  | PresencePipelineName<K>

type GenericCollectionKeys<C extends Record<string, CollectionModel>> = Exclude<
  keyof C & string,
  'pages' | 'settings' | 'redirects'
>

export type CollectionPipelineName<C extends Record<string, CollectionModel>> = {
  [K in GenericCollectionKeys<C>]: C[K]['kind'] extends 'multi'
    ? MultiCollectionPipelineName<K>
    : SingleCollectionPipelineName<K>
}[GenericCollectionKeys<C>]

export const DEFAULT_COLLECTIONS: Record<string, CollectionModel> = {
  pages: {
    kind: 'multi',
    fields: {
      slug: {},
      title: {},
      body: {},
      seo: {},
      status: {},
      shareImage: {},
      layout: {},
      parent: { type: 'ref', to: 'pages' },
    },
  },
}
