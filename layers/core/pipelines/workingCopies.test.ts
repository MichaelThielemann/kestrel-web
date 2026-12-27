import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { checkPreset } from './index'
import type { Feature, PresetEntry } from './index'
import { presetModuleConfig } from './config'
import type { PresetModuleConfigOptions } from './config'
import { adminListStep } from './collections'
import type { CollectionModel } from './collections'
import { collectionVerbs } from './capabilities'

const REVISIONS = '@michaelthielemann/kestrel-revisions-default'
const status = { type: 'enum', options: ['draft', 'finished', 'published'], required: true, localized: true }
const types: Record<string, CollectionModel> = {
  pages: {
    kind: 'multi',
    fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, body: { type: 'json' }, status },
  },
  news: { kind: 'multi', fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, status } },
}
const roles = {
  roles: { admin: ['*'], editor: ['pages.write', 'pages.publish', 'news.*'] },
  anonymous: ['pages.read', 'news.read'],
}

function options(
  features: readonly Feature[],
  extra: Partial<PresetModuleConfigOptions> = {},
): PresetModuleConfigOptions {
  return {
    dataDir: '/srv/kestrel',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/kestrel/blobs' } },
    model: { locales: ['de', 'en'], defaultLocale: 'de', types },
    features,
    roles,
    bootstrap: { username: 'admin', passwordHash: 'x' },
    ...extra,
  }
}

function composed(
  features: readonly Feature[],
  extra: Partial<PresetModuleConfigOptions> = {},
): ReturnType<typeof checkPreset> {
  return checkPreset({ modules: presetModuleConfig(options(features, extra)), features, collections: types })
}

function stepsOf(result: ReturnType<typeof checkPreset>, pipeline: string): PresetEntry[] {
  const found = result.preset.pipelines.find((entry) => entry.name === pipeline)
  if (found === undefined) throw new Error(`pipeline ${pipeline} is not composed`)
  return [...found.steps]
}

function flat(entries: readonly PresetEntry[]): string[] {
  return entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))
}

const copies = { revisions: { workingCopy: ['pages'] } }

describe('working copies, switched off', () => {
  it('composes nothing and leaves the module config without the key', () => {
    const result = composed(['revisions', 'workflow'])
    expect(result.problems).toEqual([])
    const names = result.preset.pipelines.map((pipeline) => pipeline.name)
    expect(names.filter((name) => /WorkingCopy|WorkingCopies/.test(name))).toEqual([])
    expect(
      flat(stepsOf(result, 'updatePage')).some(
        (step) => step.startsWith('revisions.keepLive') || step.startsWith('revisions.dropCopy'),
      ),
    ).toBe(false)
    const entry = presetModuleConfig(options(['revisions', 'workflow'])).find(
      (candidate) => candidate.use === REVISIONS,
    )
    expect(effectiveModuleConfig(entry ?? { use: '' })).not.toHaveProperty('workingCopies')
    expect(result.preset.triggers.some((trigger) => 'http' in trigger && trigger.http.includes('working-cop'))).toBe(
      false,
    )
  })

  it('refuses the option without the revisions feature', () => {
    expect(() => presetModuleConfig(options(['workflow'], copies))).toThrow(/needs the feature "revisions"/)
  })
})

describe('working copies, switched on', () => {
  const features: Feature[] = ['revisions', 'workflow']

  it('writes the listed collections into the module config, and true means every collection with a status', () => {
    const listed = presetModuleConfig(options(features, copies)).find((candidate) => candidate.use === REVISIONS)
    expect(effectiveModuleConfig(listed ?? { use: '' })).toMatchObject({ workingCopies: ['pages'] })
    const all = presetModuleConfig(options(features, { revisions: { workingCopy: true } })).find(
      (candidate) => candidate.use === REVISIONS,
    )
    expect(effectiveModuleConfig(all ?? { use: '' })).toMatchObject({ workingCopies: ['pages', 'news'] })
    expect(() => presetModuleConfig(options(features, { revisions: { workingCopy: ['missing'] } }))).toThrow(
      /names "missing"/,
    )
  })

  it('puts keepLive before the update and the absorbing drop after it, and the list marks its rows', () => {
    const result = composed(features, copies)
    expect(result.problems).toEqual([])
    const update = flat(stepsOf(result, 'updatePage'))
    expect(update.indexOf('revisions.keepLive:pages')).toBeGreaterThan(update.indexOf('workflow.guard:pages'))
    expect(update.indexOf('revisions.keepLive:pages')).toBeLessThan(
      update.findIndex((step) => step.startsWith('content.update:pages')),
    )
    expect(update.indexOf('revisions.dropCopy:pages?absorb=true')).toBeGreaterThan(
      update.findIndex((step) => step.startsWith('content.update:pages')),
    )
    expect(flat(stepsOf(result, 'listAllPages'))).toContain('revisions.markCopies:pages')
    expect(flat(stepsOf(result, 'updateNews')).some((step) => step.startsWith('revisions.keepLive'))).toBe(false)
  })

  it('keeps the restore of a revision behind keepLive, so a live page refuses it', () => {
    const restore = flat(stepsOf(composed(features, copies), 'restorePageRevision'))
    expect(restore).toContain('revisions.keepLive:pages')
    expect(restore.indexOf('revisions.keepLive:pages')).toBeGreaterThan(restore.indexOf('revisions.restore:pages'))
  })

  it('saves a copy after the validation of an update, behind write access, and raises no event', () => {
    const save = stepsOf(composed(features, copies), 'savePageWorkingCopy')
    expect(save).toEqual(expect.arrayContaining(['authz.require:pages.write', 'revisions.saveCopy:pages']))
    expect(save[save.length - 1]).toBe('revisions.saveCopy:pages')
    expect(flat(save).some((step) => step.startsWith('content.update') || step.startsWith('events.emit'))).toBe(false)
    expect(flat(save).some((step) => step.startsWith('validate.check:pages.body'))).toBe(true)
  })

  it('applies a copy under the publish permission, without keepLive, and ends with the update event', () => {
    const apply = stepsOf(composed(features, copies), 'applyPageWorkingCopy')
    const steps = flat(apply)
    expect(steps).toContain('authz.require:pages.publish')
    expect(steps).not.toContain('authz.require:pages.write')
    expect(steps.indexOf('revisions.applyCopy:pages')).toBeLessThan(
      steps.findIndex((step) => step.startsWith('validate.check:pages.body')),
    )
    expect(steps.some((step) => step.startsWith('revisions.keepLive'))).toBe(false)
    expect(steps).toContain('revisions.dropCopy:pages')
    expect(steps).toContain('revisions.record:pages')
    expect(steps).toContain('workflow.guard:pages')
    expect(steps.some((step) => step.startsWith('content.update:pages?expectedUpdatedAt=required'))).toBe(true)
    expect(steps.filter((step) => step.startsWith('events.emit:'))).toEqual(['events.emit:page.updated'])
    expect(steps).not.toContain('revisions.dropCopy:pages?absorb=true')
  })

  it("makes the review template's approval a four-eyes apply", () => {
    const reviewed: Record<string, CollectionModel> = {
      ...types,
      pages: {
        kind: 'multi',
        fields: { ...types.pages?.fields, status: { ...status, options: ['draft', 'review', 'published'] } },
      },
    }
    const result = checkPreset({
      modules: presetModuleConfig(
        options(features, {
          ...copies,
          workflow: { pages: 'review' },
          model: { locales: ['de', 'en'], defaultLocale: 'de', types: reviewed },
        }),
      ),
      features,
      collections: reviewed,
    })
    expect(result.problems).toEqual([])
    const apply = flat(stepsOf(result, 'applyPageWorkingCopy'))
    expect(apply).toContain('authz.require:pages.approve')
    expect(apply).toContain('revisions.applyCopy:pages?distinctEditor=true')
    expect(flat(stepsOf(result, 'savePageWorkingCopy'))).toContain('revisions.saveCopy:pages?distinctEditor=true')
  })

  it('applies under write access without the workflow feature', () => {
    const result = composed(['revisions'], copies)
    expect(result.problems).toEqual([])
    const apply = flat(stepsOf(result, 'applyPageWorkingCopy'))
    expect(apply).toContain('authz.require:pages.write')
    expect(apply).toContain('revisions.applyCopy:pages')
  })

  it('routes the read, the save, the apply, the discard and the list', () => {
    const routes = composed(features, copies).preset.triggers.filter(
      (trigger) => 'http' in trigger && trigger.http.includes('working-cop'),
    )
    expect(routes.map((trigger) => ('http' in trigger ? `${trigger.http} ${trigger.pipeline}` : ''))).toEqual([
      'GET /admin/pages/working-copies listPagesWorkingCopies',
      'GET /admin/pages/:id/working-copy pageWorkingCopy',
      'PUT /admin/pages/:id/working-copy savePageWorkingCopy',
      'POST /admin/pages/:id/working-copy/apply applyPageWorkingCopy',
      'DELETE /admin/pages/:id/working-copy discardPageWorkingCopy',
    ])
  })

  it('lists the copies where the list of all documents would list them, and reads and discards behind write access', () => {
    const result = composed(features, copies)
    const list = flat(stepsOf(result, 'listPagesWorkingCopies'))
    expect(list).toContain('authz.require:pages.manage')
    expect(list).toContain('revisions.listCopies:pages')
    expect(list).not.toContain(adminListStep('pages'))
    expect(flat(stepsOf(result, 'pageWorkingCopy'))).toEqual(
      expect.arrayContaining(['authz.require:pages.write', 'revisions.readCopy:pages']),
    )
    expect(flat(stepsOf(result, 'discardPageWorkingCopy'))).toEqual(
      expect.arrayContaining(['authz.require:pages.write', 'revisions.dropCopy:pages']),
    )
  })

  it('names the verbs for the admin only when asked', () => {
    const pagesModel = types.pages ?? { kind: 'multi', fields: {} }
    expect(collectionVerbs('pages', pagesModel)).not.toHaveProperty('applyWorkingCopy')
    expect(collectionVerbs('pages', pagesModel, undefined, undefined, true)).toMatchObject({
      workingCopy: 'pageWorkingCopy',
      saveWorkingCopy: 'savePageWorkingCopy',
      applyWorkingCopy: 'applyPageWorkingCopy',
      discardWorkingCopy: 'discardPageWorkingCopy',
      listWorkingCopies: 'listPagesWorkingCopies',
    })
  })

  it('leaves a scheduled transition and a restore from the trash outside keepLive', () => {
    const result = composed([...features, 'trash'], copies)
    expect(result.problems).toEqual([])
    expect(
      flat(stepsOf(result, 'runScheduledPageTransition')).some(
        (step) => step.startsWith('revisions.keepLive') || step.startsWith('content.update'),
      ),
    ).toBe(false)
    expect(flat(stepsOf(result, 'restorePageFromTrash')).some((step) => step.startsWith('revisions.keepLive'))).toBe(
      false,
    )
  })
})

describe('working copies, refused configurations', () => {
  const features: readonly Feature[] = ['revisions', 'workflow']
  const entryWith = (workingCopies: string[]) =>
    presetModuleConfig(options(['revisions', 'workflow'])).map((entry) =>
      entry.use === REVISIONS
        ? { use: REVISIONS, config: { ...isRecordOf(effectiveModuleConfig(entry)), workingCopies } }
        : entry,
    )

  function isRecordOf(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null ? { ...value } : {}
  }

  it('reports a collection that is not a multi collection of the model', () => {
    const result = checkPreset({
      modules: entryWith(['missing']),
      features: ['revisions', 'workflow'],
      collections: types,
    })
    expect(result.problems.map((problem) => problem.code)).toContain('preset/working-copy-unknown-collection')
  })

  it('reports working copies of a project without the revisions feature', () => {
    const modules = [
      ...presetModuleConfig(options(['workflow'])),
      { use: REVISIONS, config: { workingCopies: ['pages'] } },
    ]
    const result = checkPreset({ modules, features: ['workflow'], collections: types })
    expect(result.problems.map((problem) => problem.code)).toContain('preset/working-copy-without-revisions')
  })

  it('reports transitions into the live state that need different permissions', () => {
    const own = {
      field: 'status',
      live: 'published',
      initial: 'draft',
      transitions: {
        publish: { from: ['draft'], to: 'published', permission: 'pages.publish' },
        approve: { from: ['finished'], to: 'published', permission: 'pages.approve' },
      },
    }
    const result = composed(['revisions', 'workflow'], { ...copies, workflow: { pages: own } })
    expect(result.problems.map((problem) => problem.code)).toContain('preset/working-copy-live-permission')
  })

  it('takes the lock off a live state that presetModuleConfig composes for a collection with working copies, and leaves other collections alone', () => {
    const reviewed: Record<string, CollectionModel> = {
      ...types,
      pages: {
        kind: 'multi',
        fields: { ...types.pages?.fields, status: { ...status, options: ['draft', 'review', 'published'] } },
      },
    }
    const locked = {
      pages: { template: 'review' as const, states: { published: { locked: true } } },
      news: { template: 'default' as const, states: { published: { locked: true } } },
    }
    const modules = presetModuleConfig(
      options(features, {
        ...copies,
        workflow: locked,
        model: { locales: ['de', 'en'], defaultLocale: 'de', types: reviewed },
      }),
    )
    const entry = modules.find((candidate) => candidate.use === '@michaelthielemann/kestrel-workflow-default')
    const collections: { collections?: Record<string, { states?: Record<string, { locked?: boolean }> }> } =
      boundaryCast(effectiveModuleConfig(entry ?? { use: '' }), 'json')
    expect(collections.collections?.pages?.states?.published?.locked).toBe(false)
    expect(collections.collections?.news?.states?.published?.locked).toBe(true)
    expect(checkPreset({ modules, features, collections: reviewed }).problems).toEqual([])
  })

  it('reports a hand-written module list whose live state is locked for a collection with working copies', () => {
    const reviewed: Record<string, CollectionModel> = {
      ...types,
      pages: {
        kind: 'multi',
        fields: { ...types.pages?.fields, status: { ...status, options: ['draft', 'review', 'published'] } },
      },
    }
    const modules = presetModuleConfig(
      options(features, {
        ...copies,
        workflow: { pages: 'review' },
        model: { locales: ['de', 'en'], defaultLocale: 'de', types: reviewed },
      }),
    ).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-workflow-default'
        ? {
            use: entry.use,
            config: { collections: { pages: { template: 'review', states: { published: { locked: true } } } } },
          }
        : entry,
    )
    expect(checkPreset({ modules, features, collections: reviewed }).problems.map((problem) => problem.code)).toContain(
      'preset/working-copy-locked-live',
    )
  })

  const onStage = { news: { workflow: { field: 'stage', live: 'published', draft: 'draft' } } }
  const staged: Record<string, CollectionModel> = {
    ...types,
    news: { kind: 'multi', fields: { ...types.news?.fields, stage: status } },
  }
  const finishedLive = { news: { workflow: { field: 'status', live: 'finished', draft: 'draft' } } }
  const readingBy = (statusField: string, liveStatuses: string[]) =>
    entryWith(['news']).map((entry) =>
      entry.use === REVISIONS
        ? { use: REVISIONS, config: { ...isRecordOf(entry.config), statusField, liveStatuses } }
        : entry,
    )
  const found = (result: ReturnType<typeof checkPreset>) =>
    result.problems.filter((problem) => problem.code.startsWith('preset/working-copy'))
  const codes = (result: ReturnType<typeof checkPreset>) => found(result).map((problem) => problem.code)
  const messages = (result: ReturnType<typeof checkPreset>) =>
    found(result)
      .map((problem) => problem.message)
      .join('\n')

  it('reports a workflow on another field than the one the revisions module reads', () => {
    const result = checkPreset({
      modules: readingBy('status', ['published']),
      features: ['revisions'],
      collections: staged,
      collectionsUi: onStage,
    })
    expect(codes(result)).toEqual(['preset/working-copy-status-field'])
    expect(messages(result)).toMatch(/"news".*"stage".*"status".*"workingCopies"/)
  })

  it('accepts a workflow on another field when the revisions module reads that field', () => {
    const result = checkPreset({
      modules: readingBy('stage', ['published']),
      features: ['revisions'],
      collections: staged,
      collectionsUi: onStage,
    })
    expect(found(result)).toEqual([])
  })

  it('reports a live state the revisions module does not count as live', () => {
    const result = checkPreset({
      modules: readingBy('status', ['published']),
      features: ['revisions'],
      collections: types,
      collectionsUi: finishedLive,
    })
    expect(codes(result)).toEqual(['preset/working-copy-live-status', 'preset/working-copy-live-status'])
    expect(messages(result)).toMatch(/"news".*"finished".*straight onto the live page/)
    expect(messages(result)).toMatch(/"published".*not live in "news"/)
  })

  it('reports a state that is live elsewhere and therefore refuses the saves of a collection with working copies', () => {
    const modules = presetModuleConfig(options(features, { ...copies, collectionsUi: finishedLive }))
    const result = checkPreset({ modules, features, collections: types, collectionsUi: finishedLive })
    expect(codes(result)).toEqual(['preset/working-copy-live-status'])
    expect(messages(result)).toMatch(/"finished".*not live in "pages"/)
  })

  it("names published as the module's default when a hand-written list leaves liveStatuses out", () => {
    const modules = entryWith(['news']).map((entry) =>
      entry.use === REVISIONS ? { use: REVISIONS, config: { workingCopies: ['news'] } } : entry,
    )
    const result = checkPreset({ modules, features: ['revisions'], collections: types, collectionsUi: finishedLive })
    expect(codes(result)).toEqual(['preset/working-copy-live-status', 'preset/working-copy-live-status'])
    expect(messages(result)).toMatch(
      /"published" is the module's default of "liveStatuses".*not live in "news".*remove it from "liveStatuses" if no other collection is live in it/,
    )
    expect(messages(result)).not.toMatch(/lists "published"/)
  })
})
