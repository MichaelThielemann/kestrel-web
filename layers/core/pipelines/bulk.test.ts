import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { definePipeline, pipelineSteps, type PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import {
  BULK_LANE,
  bulkActions,
  bulkQueueConfig,
  checkPreset,
  definePreset,
  presetBulkConfig,
  presetModuleConfig,
} from './index'
import type { CollectionModel, Feature, ModuleEntry, PresetEntry, WorkflowEntry } from './index'
import type { PresetStep } from '../module-registry'
import { bulkMediaActions, configuredBulkRoutes, withBulkPipelines } from './bulk'

const BULK = '@michaelthielemann/kestrel-bulk-default'
const QUEUE = '@michaelthielemann/kestrel-events-queue'
const INBOX = '@michaelthielemann/kestrel-inbox-default'
const FEATURES: Feature[] = ['references', 'redirects', 'eventsQueue', 'bulk']
const WITH_WORKFLOW: Feature[] = [...FEATURES, 'workflow']
const WITH_TRASH: Feature[] = [...FEATURES, 'trash']

interface ModulesExtra {
  eventsQueue?: { maxAttempts: number }
  overrides?: Partial<Record<string, Record<string, unknown>>>
  workflow?: Record<string, WorkflowEntry>
  types?: Record<string, CollectionModel>
  media?: { trashRetentionDays: number }
}

function modulesFor(features: readonly Feature[], extra: ModulesExtra = {}): ModuleEntry[] {
  return presetModuleConfig({
    dataDir: '/tmp/kestrel-bulk-config',
    blobstore: {
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: '/tmp/kestrel-bulk-config/blobs' },
    },
    model: { locales: ['de', 'en'], defaultLocale: 'de', types: extra.types ?? contentTypes },
    features,
    fieldTypes,
    roles: { roles: { admin: ['*'], editor: ['pages.*'] }, anonymous: ['pages.read', 'blog.read', 'media.read'] },
    bootstrap: { username: 'admin', passwordHash: 'x' },
    ...(extra.eventsQueue === undefined ? {} : { eventsQueue: extra.eventsQueue }),
    ...(extra.overrides === undefined ? {} : { overrides: extra.overrides }),
    ...(extra.workflow === undefined ? {} : { workflow: extra.workflow }),
    ...(extra.media === undefined ? {} : { media: extra.media }),
  })
}

function configOf(modules: readonly { use: string; config?: unknown }[], use: string): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === use)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null ? { ...config } : {}
}

type Options = Parameters<typeof checkPreset>[0]

function optionsFor(
  features: readonly Feature[],
  modules: readonly { use: string; config?: unknown }[],
  extra: Partial<Options> = {},
): Options {
  return { modules, features, collections: contentTypes, fieldTypes, unlimitedLogin: true, ...extra }
}

function codes(
  features: readonly Feature[],
  modules: readonly { use: string; config?: unknown }[],
  extra: Partial<Options> = {},
): { problems: string[]; warnings: string[] } {
  const { problems, warnings } = checkPreset(optionsFor(features, modules, extra))
  return { problems: problems.map((problem) => problem.code), warnings: warnings.map((warning) => warning.code) }
}

function wired(features: readonly Feature[], extra: Partial<Options> = {}, modules = modulesFor(features)) {
  const preset = definePreset(optionsFor(features, modules, extra))
  return { preset, ...withBulkPipelines({ modules, triggers: preset.triggers, pipelines: preset.pipelines }) }
}

const names = (pipelines: readonly { name: string }[]): string[] => pipelines.map((pipeline) => pipeline.name)
const routesOf = (modules: readonly { use: string; config?: unknown }[]): unknown => configOf(modules, BULK).routes

describe('bulkActions', () => {
  it('offers publishing, taking back and deleting for a collection with a status field, and deleting alone without one', () => {
    const actions = bulkActions({
      features: FEATURES,
      collections: { pages: contentTypes.pages, team: { kind: 'multi', fields: { name: {} } } },
    })
    expect(actions).toEqual([
      {
        collection: 'pages',
        action: 'publish',
        permission: 'pages.write',
        start: 'startBulkPagePublish',
        route: { pipeline: 'bulkUpdatePage', source: 'updatePage', kind: 'change', collection: 'pages' },
        set: { status: 'published' },
      },
      {
        collection: 'pages',
        action: 'unpublish',
        permission: 'pages.write',
        start: 'startBulkPageUnpublish',
        route: { pipeline: 'bulkUpdatePage', source: 'updatePage', kind: 'change', collection: 'pages' },
        set: { status: 'draft' },
      },
      {
        collection: 'pages',
        action: 'delete',
        permission: 'pages.delete',
        start: 'startBulkPageDelete',
        route: { pipeline: 'bulkDeletePage', source: 'deletePage', kind: 'delete', collection: 'pages' },
      },
      {
        collection: 'team',
        action: 'delete',
        permission: 'team.delete',
        start: 'startBulkTeamDelete',
        route: { pipeline: 'bulkDeleteTeam', source: 'deleteTeam', kind: 'delete', collection: 'team' },
      },
      ...bulkMediaActions(false),
    ])
  })

  const MOVE = {
    collection: 'media',
    action: 'move',
    permission: 'media.write',
    start: 'startBulkMediaMove',
    route: { pipeline: 'bulkUpdateMedia', source: 'updateMedia', kind: 'moveMedia' },
  }

  it('offers moving files and deleting them for good, from the trash where the site has one', () => {
    const media = (modules: ModuleEntry[]) => bulkActions({ features: FEATURES, collections: {}, modules })
    expect(media(modulesFor(FEATURES))).toEqual([
      MOVE,
      {
        collection: 'media',
        action: 'delete',
        permission: 'media.delete',
        start: 'startBulkMediaDelete',
        route: { pipeline: 'bulkPurgeMediaItem', source: 'purgeMediaItem', kind: 'deleteMedia' },
      },
    ])
    expect(media(modulesFor(FEATURES, { media: { trashRetentionDays: 0 } }))).toEqual([
      MOVE,
      {
        collection: 'media',
        action: 'delete',
        permission: 'media.delete',
        start: 'startBulkMediaDelete',
        route: { pipeline: 'bulkDeleteMedia', source: 'deleteMedia', kind: 'deleteMedia' },
      },
    ])
  })

  it('offers every transition of a workflow behind the permission of the transition', () => {
    const pages: CollectionModel = {
      kind: 'multi',
      fields: { ...contentTypes.pages?.fields, status: { type: 'enum', options: ['draft', 'review', 'published'] } },
    }
    const types = { ...contentTypes, pages }
    const modules = modulesFor(WITH_WORKFLOW, { types, workflow: { pages: 'review' } })
    const actions = bulkActions({ features: WITH_WORKFLOW, collections: types, modules }).filter(
      (action) => action.collection === 'pages',
    )
    expect(actions.map(({ action, permission, route }) => [action, permission, route.source])).toEqual([
      ['transition-submit', 'pages.submit', 'transitionPageSubmit'],
      ['transition-approve', 'pages.approve', 'transitionPageApprove'],
      ['transition-reject', 'pages.approve', 'transitionPageReject'],
      ['transition-unpublish', 'pages.approve', 'transitionPageUnpublish'],
      ['delete', 'pages.delete', 'deletePage'],
    ])
  })

  it('writes the status of a collection the workflow option leaves out', () => {
    const modules = modulesFor(WITH_WORKFLOW, { workflow: { blog: false } })
    const actions = bulkActions({ features: WITH_WORKFLOW, collections: contentTypes, modules })
    expect(actions.filter((action) => action.collection === 'blog').map((action) => action.route.source)).toEqual([
      'updateBlog',
      'updateBlog',
      'deleteBlog',
    ])
  })

  it("sets the state the action stands for in the start step, as the collection's workflow names it", () => {
    const collections = {
      news: { kind: 'multi' as const, fields: { phase: { type: 'enum', options: ['in work', 'live & seen'] } } },
    }
    const collectionsUi = { news: { workflow: { field: 'phase', live: 'live & seen', draft: 'in work' } } }
    expect(
      bulkActions({ features: ['bulk'], collections, collectionsUi })
        .filter(({ collection }) => collection === 'news')
        .map(({ action, set }) => ({ action, set })),
    ).toEqual([
      { action: 'publish', set: { phase: 'live & seen' } },
      { action: 'unpublish', set: { phase: 'in work' } },
      { action: 'delete', set: undefined },
    ])
    const { preset } = wired(FEATURES)
    const startOf = (name: string) => preset.pipelines.find((pipeline) => pipeline.name === name)?.steps.at(-1)
    expect(startOf('startBulkPagePublish')).toBe('bulk.start:bulkUpdatePage?action=publish&set.status=published')
    expect(startOf('startBulkPageUnpublish')).toBe('bulk.start:bulkUpdatePage?action=unpublish&set.status=draft')
    expect(startOf('startBulkPageDelete')).toBe('bulk.start:bulkDeletePage?action=delete')
  })

  it('offers restoring from the trash where the collections have one, with the translations of a collection that has any', () => {
    const collections: Record<string, CollectionModel> = {
      pages: contentTypes.pages,
      crew: { kind: 'multi', fields: { name: {} } },
    }
    const restores = (features: Feature[]) =>
      bulkActions({ features, collections }).filter(({ action }) => action === 'restore')
    expect(restores(FEATURES)).toEqual([])
    expect(restores(WITH_TRASH)).toEqual([
      {
        collection: 'pages',
        action: 'restore',
        permission: 'pages.write',
        start: 'startBulkPageRestore',
        route: {
          pipeline: 'bulkRestorePageFromTrash',
          source: 'restorePageFromTrash',
          kind: 'restore',
          collection: 'pages',
          translations: 'bulkRestorePageTranslationFromTrash',
        },
        translations: {
          pipeline: 'bulkRestorePageTranslationFromTrash',
          source: 'restorePageTranslationFromTrash',
          kind: 'restoreTranslation',
          collection: 'pages',
        },
      },
      {
        collection: 'crew',
        action: 'restore',
        permission: 'crew.write',
        start: 'startBulkCrewRestore',
        route: {
          pipeline: 'bulkRestoreCrewFromTrash',
          source: 'restoreCrewFromTrash',
          kind: 'restore',
          collection: 'crew',
        },
      },
    ])
    expect(
      presetBulkConfig({ features: WITH_TRASH, collections: { pages: contentTypes.pages } }).routes.map(
        ({ pipeline }) => pipeline,
      ),
    ).toEqual([
      'bulkUpdatePage',
      'bulkDeletePage',
      'bulkRestorePageFromTrash',
      'bulkRestorePageTranslationFromTrash',
      'bulkUpdateMedia',
      'bulkDeleteMedia',
    ])
  })

  it('has no action for a single collection', () => {
    expect(
      bulkActions({ features: FEATURES, collections: contentTypes }).map((action) => action.collection),
    ).not.toContain('settings')
  })

  it('names the pipelines of a collection with an underscore as the module accepts them', () => {
    const [action] = bulkActions({
      features: FEATURES,
      collections: { press_releases: { kind: 'multi', fields: { title: {} } } },
    })
    expect(action?.route).toEqual({
      pipeline: 'bulkDeletePressReleases',
      source: 'deletePress_releases',
      kind: 'delete',
      collection: 'press_releases',
    })
  })
})

describe('the bulk feature in the preset', () => {
  it('adds nothing without the feature: no module, no lane, no pipeline and no trigger', () => {
    const features: Feature[] = ['references', 'redirects', 'eventsQueue', 'inbox']
    const modules = modulesFor(features)
    const preset = definePreset(optionsFor(features, modules))
    expect(names(preset.pipelines).filter((name) => /bulk/i.test(name))).toEqual([])
    expect(preset.triggers.filter((trigger) => /bulk/i.test(JSON.stringify(trigger)))).toEqual([])
    expect(modules.some((entry) => entry.use === BULK)).toBe(false)
    expect(configOf(modules, QUEUE).lanes).toEqual({})
    expect(configOf(modules, INBOX).types).toEqual(['account.passwordSet', 'account.updated'])
  })

  it('configures the module with a route per action and its queue lane, and composes without a problem or a warning', () => {
    const modules = modulesFor(WITH_WORKFLOW)
    const config = presetBulkConfig({ features: WITH_WORKFLOW, collections: contentTypes, modules })
    expect(configOf(modules, BULK)).toEqual(config)
    expect(configOf(modules, QUEUE).lanes).toEqual({ [BULK_LANE]: config.routes.map((route) => route.pipeline) })
    expect(codes(WITH_WORKFLOW, modules)).toEqual({ problems: [], warnings: [] })
    expect(codes(FEATURES, modulesFor(FEATURES))).toEqual({ problems: [], warnings: [] })
  })

  it('composes without the event queue, where the entries run in the process', () => {
    const features: Feature[] = ['references', 'bulk']
    const modules = modulesFor(features)
    expect(modules.some((entry) => entry.use === QUEUE)).toBe(false)
    expect(codes(features, modules)).toEqual({ problems: [], warnings: [] })
  })

  it('starts each action behind its own permission, and serves the jobs of the caller to every account with a role', () => {
    const preset = definePreset(optionsFor(WITH_WORKFLOW, modulesFor(WITH_WORKFLOW)))
    const steps = (name: string) => preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
    expect(steps('startBulkPageTransitionPublish')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.publish',
      'bulk.start:bulkTransitionPagePublish?action=transition-publish',
    ])
    expect(steps('startBulkBlogDelete')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:blog.delete',
      'bulk.start:bulkDeleteBlog?action=delete',
    ])
    expect(steps('listBulkJobs')).toEqual(['authn.requireUser', 'authz.requireRole', 'bulk.list'])
    expect(steps('readBulkJob')).toEqual(['authn.requireUser', 'authz.requireRole', 'bulk.job'])
    expect(steps('cancelBulkJob')).toEqual(['authn.requireUser', 'authz.requireRole', 'bulk.cancel'])
    expect(steps('retryBulkJob')).toEqual(['authn.requireUser', 'authz.requireRole', 'bulk.retry'])
    expect(steps('removeBulkJob')).toEqual(['authn.requireUser', 'authz.requireRole', 'bulk.remove'])
    expect(steps('advanceBulkJobs')).toEqual(['bulk.advance'])
    expect(steps('removeUserBulkJobs')).toEqual(['bulk.removeUser'])
    expect(preset.triggers).toEqual(
      expect.arrayContaining([
        { http: 'POST /admin/pages/bulk/transition-publish', pipeline: 'startBulkPageTransitionPublish' },
        { http: 'POST /admin/blog/bulk/delete', pipeline: 'startBulkBlogDelete' },
        { http: 'GET /admin/bulk-jobs', pipeline: 'listBulkJobs' },
        { http: 'GET /admin/bulk-jobs/:id', pipeline: 'readBulkJob' },
        { http: 'POST /admin/bulk-jobs/:id/cancel', pipeline: 'cancelBulkJob' },
        { http: 'POST /admin/bulk-jobs/:id/retry', pipeline: 'retryBulkJob' },
        { http: 'POST /admin/bulk-jobs/:id/remove', pipeline: 'removeBulkJob' },
        { cron: '* * * * *', pipeline: 'advanceBulkJobs' },
        { event: 'user.deleted', pipeline: 'removeUserBulkJobs' },
      ]),
    )
  })

  it('records no audit entry for a job, with the recording of changes on', () => {
    const features: Feature[] = [...WITH_WORKFLOW, 'audit']
    const preset = definePreset(optionsFor(features, modulesFor(features), { audit: { recordChanges: true } }))
    const audited = new Set(
      preset.pipelines
        .filter((pipeline) => pipelineSteps(pipeline.steps).some((step) => step.startsWith('audit.')))
        .map((pipeline) => pipeline.name),
    )
    expect(
      preset.triggers.filter(
        (trigger) => 'event' in trigger && trigger.event.startsWith('bulk.') && audited.has(trigger.pipeline),
      ),
    ).toEqual([])
  })

  it('tells the person who started a job through the inbox when it failed or was stopped, with no other name', () => {
    const features: Feature[] = [...FEATURES, 'inbox']
    const modules = modulesFor(features)
    expect(configOf(modules, INBOX).types).toContain('bulk.finished')
    const preset = definePreset(optionsFor(features, modules))
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'inboxBulkFinished')?.steps).toEqual([
      'inbox.deliver:bulk.finished?to=userId&params=action,collection,jobId,state,failed',
    ])
    expect(preset.triggers).toContainEqual({ event: 'bulk.finished', pipeline: 'inboxBulkFinished' })
  })

  it("raises the queue's attempts above the module's, also when an override raises those", () => {
    expect(configOf(modulesFor(FEATURES), QUEUE)).not.toHaveProperty('maxAttempts')
    expect(configOf(modulesFor(FEATURES, { eventsQueue: { maxAttempts: 2 } }), QUEUE).maxAttempts).toBe(4)
    const raised = modulesFor(FEATURES, { overrides: { [BULK]: { maxAttempts: 6 } } })
    expect(configOf(raised, QUEUE).maxAttempts).toBe(7)
    expect(codes(FEATURES, raised).problems).toEqual([])
    const both: Feature[] = [...FEATURES, 'transfer']
    expect(configOf(modulesFor(both, { overrides: { [BULK]: { maxAttempts: 9 } } }), QUEUE).maxAttempts).toBe(10)
  })

  it('lets a project move the cron, and names the feature when it is off', () => {
    const modules = modulesFor(FEATURES)
    expect(
      definePreset(optionsFor(FEATURES, modules, { schedules: { advanceBulkJobs: '*/2 * * * *' } })).triggers,
    ).toContainEqual({ cron: '*/2 * * * *', pipeline: 'advanceBulkJobs' })
    const off = FEATURES.filter((feature) => feature !== 'bulk')
    expect(codes(off, modulesFor(off), { schedules: { advanceBulkJobs: '*/2 * * * *' } }).problems).toEqual([
      'preset/schedule-feature-off',
    ])
  })
})

describe('checkPreset with the bulk feature', () => {
  it('refuses a queue that runs a derived pipeline in no lane', () => {
    const modules = modulesFor(FEATURES).map((entry) =>
      entry.use === QUEUE ? { use: QUEUE, config: { lanes: {} } } : entry,
    )
    expect(codes(FEATURES, modules).problems).toEqual(['preset/bulk-lane'])
  })

  it('accepts the lane of a hand-written queue entry that takes it from bulkQueueConfig()', () => {
    const { routes } = presetBulkConfig({
      features: FEATURES,
      collections: contentTypes,
      modules: modulesFor(FEATURES),
    })
    const modules = modulesFor(FEATURES).map((entry) =>
      entry.use === QUEUE ? { use: QUEUE, config: { ...bulkQueueConfig({ routes }) } } : entry,
    )
    expect(codes(FEATURES, modules).problems).toEqual([])
  })

  it('refuses a queue that an override makes give up no later than the module', () => {
    expect(codes(FEATURES, modulesFor(FEATURES, { overrides: { [QUEUE]: { maxAttempts: 3 } } })).problems).toEqual([
      'preset/bulk-attempts',
    ])
    expect(codes(FEATURES, modulesFor(FEATURES, { overrides: { [QUEUE]: { maxAttempts: 4 } } })).problems).toEqual([])
  })

  it('warns about an entry without routes, which starts no job', () => {
    const modules = modulesFor(FEATURES).map((entry) => (entry.use === BULK ? { use: BULK, config: {} } : entry))
    const { problems, warnings } = checkPreset(optionsFor(FEATURES, modules))
    expect(problems.map((problem) => problem.code)).toEqual([])
    expect(warnings.map((warning) => [warning.code, warning.hint?.includes('presetBulkConfig')])).toEqual([
      ['preset/bulk-no-routes', true],
    ])
  })

  it('composes a start route only for the actions a written entry has a route for', () => {
    const routes = [{ pipeline: 'bulkDeletePage', source: 'deletePage', kind: 'delete', collection: 'pages' }]
    const modules = modulesFor(FEATURES).map((entry) =>
      entry.use === BULK ? { use: BULK, config: { routes } } : entry,
    )
    expect(
      names(definePreset(optionsFor(FEATURES, modules)).pipelines).filter((name) => name.startsWith('startBulk')),
    ).toEqual(['startBulkPageDelete'])
  })

  it('names an action whose pipeline the preset excludes, once per pipeline', () => {
    const { warnings } = checkPreset(optionsFor(FEATURES, modulesFor(FEATURES), { exclude: ['updatePage'] }))
    const missing = warnings.filter((warning) => warning.code === 'preset/bulk-source-missing')
    expect(missing.map((warning) => warning.pipeline)).toEqual(['bulkUpdatePage'])
    expect(missing[0]?.message).toContain('"updatePage"')
    expect(missing[0]?.hint).toContain('pipelines/index.ts')
  })

  it('warns that an action whose pipeline cannot run for an entry of a job stays with the browser', () => {
    const deletePage: PresetEntry<PresetStep>[] = [
      'authn.requireUser',
      'authz.require:pages.delete',
      'authn.requireRecentAuth:900',
      { atomic: ['content.expect:pages', 'content.remove:pages', 'site.indexPath:pages'] },
      'events.emit:page.deleted',
      'events.relay',
    ]
    const { problems, warnings } = checkPreset(
      optionsFor(['bulk'], modulesFor(['bulk']), { overrides: { deletePage } }),
    )
    expect(problems.map((problem) => problem.code)).toEqual([])
    const refused = warnings.filter((warning) => warning.code === 'preset/bulk-not-derivable')
    expect(refused.map((warning) => warning.pipeline)).toEqual(['bulkDeletePage'])
    expect(refused[0]?.message).toContain('authn.requireRecentAuth')
  })

  it('starts a transition named like an action of the trash as a job of its own, beside that action', () => {
    const back = { from: 'published', to: 'draft', permission: 'pages.publish' }
    const pages: WorkflowEntry = {
      field: 'status',
      live: 'published',
      initial: 'draft',
      transitions: {
        publish: { from: 'draft', to: 'published', permission: 'pages.publish' },
        delete: back,
        restore: back,
      },
    }
    const features: Feature[] = [...WITH_TRASH, 'workflow']
    const label = { de: 'Ausmustern', en: 'Retire' }
    const collectionsUi: Record<string, object> = {
      pages: { workflowLabels: { transitions: { delete: label, restore: label } } },
    }
    const { preset, problems, warnings } = checkPreset(
      optionsFor(features, modulesFor(features, { workflow: { pages } }), { collectionsUi }),
    )
    expect([problems, warnings]).toEqual([[], []])
    const startOf = (route: string) => {
      const name = preset.triggers.find((trigger) => 'http' in trigger && trigger.http === route)?.pipeline
      return preset.pipelines.find((pipeline) => pipeline.name === name)?.steps.slice(-2)
    }
    expect(startOf('POST /admin/pages/bulk/transition-delete')).toEqual([
      'authz.require:pages.publish',
      'bulk.start:bulkTransitionPageDelete?action=transition-delete',
    ])
    expect(startOf('POST /admin/pages/bulk/transition-restore')).toEqual([
      'authz.require:pages.publish',
      'bulk.start:bulkTransitionPageRestore?action=transition-restore',
    ])
    expect(startOf('POST /admin/pages/bulk/delete')).toEqual([
      'authz.require:pages.delete',
      'bulk.start:bulkDeletePage?action=delete',
    ])
    expect(startOf('POST /admin/pages/bulk/restore')).toEqual([
      'authz.require:pages.write',
      'bulk.start:bulkRestorePageFromTrash?action=restore',
    ])
  })
})

describe('withBulkPipelines', () => {
  const FEATURE_SETS: Feature[][] = [
    ['bulk'],
    ['bulk', 'eventsQueue'],
    ['bulk', 'workflow', 'revisions', 'trash', 'references', 'links', 'redirects', 'audit', 'inbox'],
    [
      'bulk',
      'workflow',
      'revisions',
      'trash',
      'references',
      'links',
      'redirects',
      'audit',
      'inbox',
      'eventsQueue',
      'transfer',
    ],
    ['bulk', 'revisions', 'trash', 'references', 'eventsQueue'],
  ]

  it.each(FEATURE_SETS.map((features) => [features.join(', '), features] as const))(
    'derives every action with the features %s',
    (_label, features) => {
      const result = wired(features)
      expect(result.left).toEqual([])
      const { routes } = presetBulkConfig({ features, collections: contentTypes, modules: modulesFor(features) })
      expect(routesOf(result.modules)).toMatchObject(routes)
      expect(routesOf(result.modules)).toHaveLength(routes.length)
      expect(names(result.pipelines)).toEqual(expect.arrayContaining(routes.map((route) => route.pipeline)))
      expect(result.triggers).toEqual(
        expect.arrayContaining(
          routes.map((route) => ({ event: `bulk.${route.pipeline}.scheduled`, pipeline: route.pipeline })),
        ),
      )
    },
  )

  it('returns everything as given without the module', () => {
    const wiring = { modules: [{ use: QUEUE, config: {} }], triggers: [], pipelines: [] }
    const result = withBulkPipelines(wiring)
    expect(result.triggers).toBe(wiring.triggers)
    expect(result.pipelines).toBe(wiring.pipelines)
    expect(result.modules).toBe(wiring.modules)
    expect(result.left).toEqual([])
  })

  it("derives from the final list, a project's own patches included", () => {
    const { preset } = wired(FEATURES)
    const own = preset.pipelines.map((pipeline) =>
      pipeline.name === 'deletePage'
        ? definePipeline({
            name: 'deletePage',
            steps: [
              'authn.requireUser',
              'authz.require:pages.delete',
              'project.stamp',
              { atomic: ['content.remove:pages'] },
              'events.emit:page.deleted',
            ],
          })
        : pipeline,
    )
    const result = withBulkPipelines({ modules: modulesFor(FEATURES), triggers: preset.triggers, pipelines: own })
    expect(result.pipelines.find((pipeline) => pipeline.name === 'bulkDeletePage')?.steps).toEqual([
      'bulk.loadEntry:bulkDeletePage',
      'authn.identifyActor',
      'authz.require:pages.delete',
      'project.stamp',
      { atomic: ['bulk.recordWrite', 'content.expect:pages', 'content.remove:pages'] },
      'events.emit:page.deleted',
    ])
  })

  const madeUpFor = (result: { modules: readonly ModuleEntry[] }) =>
    Object.fromEntries(configuredBulkRoutes(result.modules).map((route) => [route.pipeline, route.madeUpFor]))

  it('names the steps behind the write that the event queue or a schedule makes up for, those of the pipeline alone', () => {
    expect(madeUpFor(wired(FEATURES))).toMatchObject({
      bulkUpdatePage: ['site.announcePaths', 'events.relay'],
      bulkDeletePage: ['site.announcePaths', 'events.relay'],
      bulkDeleteTeam: ['events.relay'],
    })
    expect(madeUpFor(wired(['bulk']))).toMatchObject({
      bulkUpdatePage: ['site.announcePaths'],
      bulkDeleteTeam: undefined,
    })
    const { preset } = wired(FEATURES)
    const own = preset.pipelines.map((pipeline) =>
      pipeline.name === 'deletePage'
        ? definePipeline({
            name: 'deletePage',
            steps: [
              'authn.requireUser',
              'events.relay',
              { atomic: ['content.remove:pages', 'events.emit:page.deleted'] },
              'project.purge',
            ],
          })
        : pipeline,
    )
    expect(
      madeUpFor(withBulkPipelines({ modules: modulesFor(FEATURES), triggers: preset.triggers, pipelines: own })),
    ).toMatchObject({ bulkDeletePage: undefined })
  })

  it('runs a file through the pipelines of the single action, and lets the queue make up for the relay alone', () => {
    const result = wired(FEATURES)
    const stepsOf = (name: string) => result.pipelines.find((pipeline) => pipeline.name === name)?.steps
    expect(stepsOf('bulkUpdateMedia')).toEqual([
      'bulk.loadEntry:bulkUpdateMedia',
      'authn.identifyActor',
      'authz.requireRole',
      'authz.require:media.write',
      'authz.keepFields:media',
      'media.expectTexts',
      'media.update',
      'events.emit:media.updated',
      'bulk.recordCorrectedWrite',
      'events.relay',
      'authz.fields:media?shape=item',
    ])
    expect(stepsOf('bulkPurgeMediaItem')).toEqual([
      'bulk.loadEntry:bulkPurgeMediaItem',
      'authn.identifyActor',
      'authz.requireRole',
      'authz.require:media.delete',
      'references.guard:media',
      'media.removeTrashed',
      'references.recheck:media',
      'events.emit:media.deleted',
      'bulk.recordWrite',
      'events.relay',
    ])
    expect(madeUpFor(result)).toMatchObject({ bulkUpdateMedia: ['events.relay'], bulkPurgeMediaItem: ['events.relay'] })
    expect(madeUpFor(wired(['bulk']))).toMatchObject({ bulkUpdateMedia: undefined, bulkPurgeMediaItem: undefined })
  })

  it('follows an override of the trash of the files, which presetModuleConfig applies last', () => {
    const modules = modulesFor(FEATURES, {
      overrides: { '@michaelthielemann/kestrel-media-default': { trashRetentionDays: 7 } },
      media: { trashRetentionDays: 0 },
    })
    const result = wired(FEATURES, {}, modules)
    expect(names(result.pipelines)).toEqual(expect.arrayContaining(['startBulkMediaDelete', 'bulkPurgeMediaItem']))
    expect(names(result.pipelines)).not.toContain('bulkDeleteMedia')
  })

  it('does not count the paths of a page as made up for when no schedule resumes them', () => {
    const { preset } = wired(FEATURES)
    const result = withBulkPipelines({
      modules: modulesFor(FEATURES),
      triggers: preset.triggers.filter((trigger) => trigger.pipeline !== 'resumePaths'),
      pipelines: preset.pipelines,
    })
    expect(madeUpFor(result)).toMatchObject({ bulkUpdatePage: ['events.relay'] })
  })

  it('leaves an action out of module, lane, pipelines and routes when its pipeline is not booted', () => {
    const { modules, pipelines, triggers, left } = wired(FEATURES, { exclude: ['updatePage'] })
    expect(JSON.stringify(routesOf(modules))).not.toContain('bulkUpdatePage')
    expect(JSON.stringify(configOf(modules, QUEUE).lanes)).not.toContain('bulkUpdatePage')
    expect(names(pipelines).filter((name) => /^(startBulkPage|bulkUpdatePage)/.test(name))).toEqual([
      'startBulkPageDelete',
    ])
    expect(triggers.map((trigger) => trigger.pipeline)).not.toContain('startBulkPagePublish')
    expect(left).toEqual([])
  })

  it('leaves an action out whose start pipeline a project excludes', () => {
    const { modules, pipelines } = wired(FEATURES, { exclude: ['startBulkPageDelete'] })
    expect(JSON.stringify(routesOf(modules))).not.toContain('bulkDeletePage')
    expect(names(pipelines)).not.toContain('bulkDeletePage')
  })

  it("leaves an action out that a project's own pipeline makes impossible for a job, and says why", () => {
    const { preset } = wired(FEATURES)
    const own = preset.pipelines.map((pipeline) =>
      pipeline.name === 'deletePage'
        ? definePipeline({
            name: 'deletePage',
            steps: ['authn.requireUser', 'authz.require:pages.delete', 'content.remove:pages'],
          })
        : pipeline,
    )
    const result = withBulkPipelines({ modules: modulesFor(FEATURES), triggers: preset.triggers, pipelines: own })
    expect(names(result.pipelines)).not.toContain('startBulkPageDelete')
    expect(result.left.map((entry) => entry.pipeline)).toEqual(['bulkDeletePage'])
    expect(result.left[0]?.message).toContain('atomic group')
  })

  const rerouted = (triggers: readonly TriggerConfig[]): TriggerConfig[] =>
    triggers.map((trigger) =>
      'http' in trigger && trigger.pipeline === 'deletePage' ? { ...trigger, pipeline: 'guardedDeletePage' } : trigger,
    )

  it.each([
    ['a project sends to a pipeline of its own', rerouted],
    [
      'a project removes',
      (triggers: readonly TriggerConfig[]) => triggers.filter((trigger) => trigger.pipeline !== 'deletePage'),
    ],
  ])('leaves an action out whose single route %s, and says why', (_label, change) => {
    const { preset } = wired(FEATURES)
    const own = [
      ...preset.pipelines,
      definePipeline({ name: 'guardedDeletePage', steps: ['authn.requireUser', 'project.guard'] }),
    ]
    const result = withBulkPipelines({
      modules: modulesFor(FEATURES),
      triggers: change(preset.triggers),
      pipelines: own,
    })
    expect(JSON.stringify(routesOf(result.modules))).not.toContain('bulkDeletePage')
    expect(JSON.stringify(configOf(result.modules, QUEUE).lanes)).not.toContain('bulkDeletePage')
    expect(names(result.pipelines).filter((name) => /[dD]eletePage$|PageDelete$/.test(name))).toEqual([
      'deletePage',
      'guardedDeletePage',
    ])
    expect(result.triggers.map((trigger) => trigger.pipeline)).not.toContain('startBulkPageDelete')
    expect(names(result.pipelines)).toContain('startBulkPagePublish')
    expect(result.left.map(({ code, pipeline }) => ({ code, pipeline }))).toEqual([
      { code: 'preset/bulk-source-unrouted', pipeline: 'bulkDeletePage' },
    ])
    expect(result.left[0]?.message).toContain('no HTTP trigger runs "deletePage"')
    expect(result.left[0]?.hint).toContain('"deletePage"')
  })

  const clearPages = definePipeline({
    name: 'clearPages',
    steps: ['authn.requireUser', 'bulk.start:bulkDeletePage?action=clear'],
  })
  const clearing: TriggerConfig = { http: 'POST /admin/pages/clear', pipeline: 'clearPages' }
  const deleteRoute = { pipeline: 'bulkDeletePage', source: 'deletePage', kind: 'delete', collection: 'pages' }

  it.each([
    ['the preset derived', modulesFor(FEATURES)],
    [
      'the module list writes',
      modulesFor(FEATURES).map((entry) =>
        entry.use === BULK ? { use: BULK, config: { routes: [deleteRoute] } } : entry,
      ),
    ],
  ])(
    "keeps a pipeline of the project's own that starts an action whose single route is gone, for a route %s, and says that its jobs run",
    (_label, modules) => {
      const preset = definePreset(optionsFor(FEATURES, modules))
      const result = withBulkPipelines({
        modules,
        triggers: [...rerouted(preset.triggers), clearing],
        pipelines: [...preset.pipelines, clearPages],
      })
      expect(routesOf(result.modules)).toEqual(expect.arrayContaining([expect.objectContaining(deleteRoute)]))
      expect(bulkLane(result.modules)).toContain('bulkDeletePage')
      expect(names(result.pipelines)).toEqual(expect.arrayContaining(['bulkDeletePage', 'clearPages']))
      expect(result.triggers).toEqual(
        expect.arrayContaining([clearing, { event: 'bulk.bulkDeletePage.scheduled', pipeline: 'bulkDeletePage' }]),
      )
      expect(names(result.pipelines)).not.toContain('startBulkPageDelete')
      expect(result.left.map(({ code, pipeline }) => ({ code, pipeline }))).toEqual([
        { code: 'preset/bulk-source-unrouted', pipeline: 'bulkDeletePage' },
      ])
      expect(result.left[0]?.message).toContain('"clearPages"')
      expect(result.left[0]?.message).not.toContain('does not run')
      expect(result.left[0]?.hint).toContain('"clearPages"')
    },
  )

  it('keeps a start pipeline of the preset that the project replaced with its own steps', () => {
    const { preset } = wired(FEATURES)
    const own = definePipeline({
      name: 'startBulkPageDelete',
      steps: ['authn.requireUser', 'project.guard', 'bulk.start:bulkDeletePage?action=delete'],
    })
    const result = withBulkPipelines({
      modules: modulesFor(FEATURES),
      triggers: rerouted(preset.triggers),
      pipelines: preset.pipelines.map((pipeline) => (pipeline.name === own.name ? own : pipeline)),
    })
    expect(result.pipelines.find(({ name }) => name === own.name)).toEqual(own)
    expect(result.triggers).toContainEqual({ http: 'POST /admin/pages/bulk/delete', pipeline: 'startBulkPageDelete' })
    expect(names(result.pipelines)).toContain('bulkDeletePage')
    expect(result.left[0]?.message).toContain('"startBulkPageDelete"')
  })

  it.each([
    [
      'is not booted',
      (pipelines: readonly PipelineDefinition[]) => pipelines.filter(({ name }) => name !== 'deletePage'),
    ],
    [
      'cannot run for an entry of a job',
      (pipelines: readonly PipelineDefinition[]) =>
        pipelines.map((pipeline) =>
          pipeline.name === 'deletePage'
            ? definePipeline({ name: 'deletePage', steps: ['authn.requireUser', 'content.remove:pages'] })
            : pipeline,
        ),
    ],
  ])(
    "leaves a derived route that a pipeline of the project's own starts for the module to refuse at boot, when its source %s",
    (_label, change) => {
      const { preset } = wired(FEATURES)
      const result = withBulkPipelines({
        modules: modulesFor(FEATURES),
        triggers: [...preset.triggers, clearing],
        pipelines: [...change(preset.pipelines), clearPages],
      })
      expect(names(result.pipelines)).toContain('clearPages')
      expect(result.triggers).toContainEqual(clearing)
      expect(routesOf(result.modules)).toEqual(expect.arrayContaining([expect.objectContaining(deleteRoute)]))
      expect(result.left).toEqual([])
    },
  )

  const restoring = (pipelines: readonly { name: string }[]): string[] =>
    names(pipelines)
      .filter((name) => /^(startBulkPageRestore|bulkRestorePage)/.test(name))
      .sort()

  it('runs a restore as the single actions, its translations included, and lets the queue and the schedule make up for the same steps', () => {
    const { modules, pipelines, preset } = wired(WITH_TRASH)
    const stepsOf = (list: readonly { name: string; steps: readonly PresetEntry[] }[], name: string) =>
      list.find((pipeline) => pipeline.name === name)?.steps ?? []
    for (const single of ['restorePageFromTrash', 'restorePageTranslationFromTrash']) {
      const name = `bulk${single.charAt(0).toUpperCase()}${single.slice(1)}`
      const own = pipelineSteps(stepsOf(preset.pipelines, single)).map((step) =>
        step === 'authn.requireUser' ? 'authn.identifyActor' : step,
      )
      expect(
        pipelineSteps(stepsOf(pipelines, name)).filter(
          (step) => !['bulk.recordRestore', 'bulk.expectUntranslated'].includes(step),
        ),
      ).toEqual([`bulk.loadEntry:${name}`, ...own])
      expect(madeUpFor({ modules })).toMatchObject({ [name]: ['site.announcePaths', 'events.relay'] })
      expect(
        boundaryCast<{ lanes: Record<string, string[]> }>(configOf(modules, QUEUE), 'host').lanes[BULK_LANE],
      ).toContain(name)
    }
  })

  it.each([
    ['the project leaves the restore of a translation out', 'restorePageTranslationFromTrash', false, []],
    [
      'the project sends the restore of a translation elsewhere',
      'restorePageTranslationFromTrash',
      true,
      ['bulkRestorePageTranslationFromTrash'],
    ],
    ['the project sends the restore of a page elsewhere', 'restorePageFromTrash', true, ['bulkRestorePageFromTrash']],
  ])(
    'restores no page as a job without its translations, nor the other way round, when %s',
    (_label, single, booted, left) => {
      for (const written of [false, true]) {
        const composed = modulesFor(WITH_TRASH)
        const modules = written
          ? composed.map((entry) =>
              entry.use === BULK ? { use: BULK, config: { routes: routesOf(composed) } } : entry,
            )
          : composed
        if (written && !booted) continue
        const preset = definePreset(optionsFor(WITH_TRASH, modules))
        const result = withBulkPipelines({
          modules,
          triggers: preset.triggers.filter((trigger) => trigger.pipeline !== single),
          pipelines: preset.pipelines.filter((pipeline) => booted || pipeline.name !== single),
        })
        expect(restoring(result.pipelines)).toEqual([])
        expect(JSON.stringify([routesOf(result.modules), configOf(result.modules, QUEUE).lanes])).not.toContain(
          'bulkRestorePage',
        )
        expect(result.triggers.map((trigger) => trigger.pipeline)).not.toContain('startBulkPageRestore')
        expect(result.left.map(({ pipeline }) => pipeline)).toEqual(left)
        expect(names(result.pipelines)).toContain('startBulkTeamRestore')
      }
    },
  )

  it('knows which step names the document of a translation, also when the project knows nothing of that step before the boot', () => {
    const { preset } = wired(WITH_TRASH)
    const pipelines = preset.pipelines.map((pipeline) =>
      pipeline.name === 'restorePageTranslationFromTrash'
        ? definePipeline({ name: pipeline.name, steps: [...pipeline.steps, 'project.note'] })
        : pipeline,
    )
    const result = withBulkPipelines(
      { modules: modulesFor(WITH_TRASH), triggers: preset.triggers, pipelines },
      (spec) => (spec === 'project.note' ? { summary: 'Note the page', reads: ['params.id'], writes: [] } : undefined),
    )
    expect(result.left).toEqual([])
    expect(restoring(result.pipelines)).toEqual([
      'bulkRestorePageFromTrash',
      'bulkRestorePageTranslationFromTrash',
      'startBulkPageRestore',
    ])
  })

  const writtenQueue = (entry: ModuleEntry): ModuleEntry =>
    entry.use === QUEUE ? { use: QUEUE, config: configOf([entry], QUEUE) } : entry
  const bulkLane = (modules: readonly ModuleEntry[]): unknown =>
    boundaryCast<{ lanes: Record<string, string[]> }>(configOf(modules, QUEUE), 'host').lanes[BULK_LANE]

  it('takes a written route out of module and lane whose single route is gone and that only the preset starts, and keeps the others', () => {
    const deletes = { pipeline: 'bulkDeletePage', source: 'deletePage', kind: 'delete', collection: 'pages' }
    const updates = { pipeline: 'bulkUpdatePage', source: 'updatePage', kind: 'change', collection: 'pages' }
    const modules = modulesFor(FEATURES).map((entry) =>
      entry.use === BULK ? { use: BULK, config: { routes: [deletes, updates], maxAttempts: 2 } } : writtenQueue(entry),
    )
    const preset = definePreset(optionsFor(FEATURES, modules))
    const result = withBulkPipelines({ modules, triggers: rerouted(preset.triggers), pipelines: preset.pipelines })
    expect(configOf(result.modules, BULK)).toEqual({ routes: [updates], maxAttempts: 2 })
    expect(bulkLane(modules)).toContain('bulkDeletePage')
    expect(bulkLane(result.modules)).not.toContain('bulkDeletePage')
    expect(bulkLane(result.modules)).toContain('bulkUpdatePage')
    expect(names(result.pipelines)).not.toContain('bulkDeletePage')
    expect(result.left.map(({ code, pipeline }) => ({ code, pipeline }))).toEqual([
      { code: 'preset/bulk-source-unrouted', pipeline: 'bulkDeletePage' },
    ])
  })

  it('takes a derived route it leaves out from the lane of a written queue entry, which would refuse the boot', () => {
    const modules = modulesFor(FEATURES).map(writtenQueue)
    const preset = definePreset(optionsFor(FEATURES, modules))
    const result = withBulkPipelines({ modules, triggers: rerouted(preset.triggers), pipelines: preset.pipelines })
    expect(bulkLane(modules)).toContain('bulkDeletePage')
    expect(bulkLane(result.modules)).not.toContain('bulkDeletePage')
    expect(bulkLane(result.modules)).toContain('bulkUpdatePage')
  })

  it('keeps a written route for the module to refuse at boot', () => {
    const routes = [{ pipeline: 'bulkUpdatePage', source: 'updatePage', kind: 'change', collection: 'pages' }]
    const modules = modulesFor(FEATURES).map((entry) =>
      entry.use === BULK ? { use: BULK, config: { routes } } : entry,
    )
    const preset = definePreset(optionsFor(FEATURES, modules, { exclude: ['updatePage'] }))
    const result = withBulkPipelines({ modules, triggers: preset.triggers, pipelines: preset.pipelines })
    expect(routesOf(result.modules)).toEqual(routes)
    expect(names(result.pipelines)).toContain('startBulkPagePublish')
  })
})
