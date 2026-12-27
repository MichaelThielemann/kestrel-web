import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { describe, expect, it } from 'vitest'
import { checkPreset, definePreset } from './index'
import type { Feature, PresetEntry, PresetStep } from './index'
import { presetModuleConfig } from './config'
import type { ModuleEntry, PresetModuleConfigOptions } from './config'
import type { CollectionModel } from './collections'
import { isRecord } from './module-config'
import { unguardedWrites } from './precondition'
import { WORKFLOW_MODULE } from './workflow'

const status = { type: 'enum', options: ['draft', 'finished', 'published'], required: true, localized: true }
const types: Record<string, CollectionModel> = {
  pages: {
    kind: 'multi',
    fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, body: { type: 'json' }, status },
  },
  news: { kind: 'multi', fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, status } },
}
const blobstore = { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/kestrel/blobs' } }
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
    blobstore,
    model: { locales: ['de', 'en'], defaultLocale: 'de', types },
    features,
    roles,
    bootstrap: { username: 'admin', passwordHash: 'x' },
    ...extra,
  }
}

function withoutModule(modules: readonly ModuleEntry[], use: string): ModuleEntry[] {
  return modules.filter((entry) => entry.use !== use)
}

function composed(
  features: readonly Feature[],
  extra: Partial<PresetModuleConfigOptions> = {},
  collections: Record<string, CollectionModel> = types,
): ReturnType<typeof checkPreset> {
  return checkPreset({ modules: presetModuleConfig(options(features, extra)), features, collections })
}

function stepsOf(result: ReturnType<typeof checkPreset>, pipeline: string): PresetEntry[] {
  const found = result.preset.pipelines.find((entry) => entry.name === pipeline)
  if (found === undefined) throw new Error(`pipeline ${pipeline} is not composed`)
  return [...found.steps]
}

function flat(entries: readonly PresetEntry[]): string[] {
  return entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))
}

describe('the transitions require the version the editor read', () => {
  const transition = 'transitionPagePublish'

  it('puts content.expect before workflow.apply in every transition pipeline, except for a collection in lastWriteWins', () => {
    const steps = flat(stepsOf(composed(['workflow']), transition))
    expect(steps.indexOf('content.expect:pages')).toBeGreaterThan(-1)
    expect(steps.indexOf('content.expect:pages')).toBeLessThan(steps.indexOf('workflow.apply:pages?transition=publish'))
    expect(flat(stepsOf(composed(['workflow'], {}, types), 'transitionNewsPublish'))).toContain('content.expect:news')
    const modules = presetModuleConfig(options(['workflow']))
    const exempt = checkPreset({ modules, features: ['workflow'], collections: types, lastWriteWins: ['pages'] })
    expect(flat(stepsOf(exempt, transition))).not.toContain('content.expect:pages')
    expect(flat(stepsOf(exempt, 'transitionNewsPublish'))).toContain('content.expect:news')
  })

  it('counts a transition step without content.expect before it as an unguarded write, unless its collection is in lastWriteWins', () => {
    const apply: PresetEntry<PresetStep> = { atomic: ['workflow.apply:pages?transition=publish'] }
    expect(unguardedWrites(['authz.requireRole', apply], new Set())).toEqual([
      'workflow.apply:pages?transition=publish',
    ])
    expect(unguardedWrites(['authz.requireRole', 'content.expect:pages', apply], new Set())).toEqual([])
    expect(unguardedWrites(['authz.requireRole', apply], new Set(['pages']))).toEqual([])
  })
})

describe('presetModuleConfig with the workflow option', () => {
  it('adds the workflow module with the default definition for every collection that has a status', () => {
    const entry = presetModuleConfig(options(['workflow'])).find((candidate) => candidate.use === WORKFLOW_MODULE)
    expect(entry).toBeDefined()
    expect(effectiveModuleConfig(entry ?? { use: '' })).toEqual({ collections: { pages: 'default', news: 'default' } })
  })

  it('takes a template or a definition from the option and leaves out a collection set to false', () => {
    const entry = presetModuleConfig(options(['workflow'], { workflow: { news: false, pages: 'default' } })).find(
      (candidate) => candidate.use === WORKFLOW_MODULE,
    )
    expect(effectiveModuleConfig(entry ?? { use: '' })).toEqual({ collections: { pages: 'default' } })
  })

  it('adds no module without the feature, and refuses the option without it', () => {
    expect(presetModuleConfig(options([])).some((entry) => entry.use === WORKFLOW_MODULE)).toBe(false)
    expect(() => presetModuleConfig(options([], { workflow: { pages: 'default' } }))).toThrow(
      /needs the "workflow" feature/,
    )
  })

  it('refuses a collection that is not a multi collection of the model', () => {
    expect(() => presetModuleConfig(options(['workflow'], { workflow: { missing: 'default' } }))).toThrow(
      /names "missing"/,
    )
  })

  it('gives a collection whose status values are its own the same transitions over them', () => {
    const own: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          body: { type: 'json' },
          status: { type: 'enum', options: ['hidden', 'listed'], required: true },
        },
      },
    }
    const modules = presetModuleConfig(
      options(['workflow'], {
        model: { types: own },
        collectionsUi: { pages: { workflow: { field: 'status', live: 'listed', draft: 'hidden' } } },
      }),
    )
    const result = checkPreset({
      modules,
      features: ['workflow'],
      collections: own,
      collectionsUi: { pages: { workflow: { field: 'status', live: 'listed', draft: 'hidden' } } },
    })
    expect(
      result.problems.filter((problem) => problem.code === 'preset/workflow-label').map((problem) => problem.message),
    ).toEqual([expect.stringContaining('states["hidden"]'), expect.stringContaining('states["listed"]')])
  })
})

describe('a preset without the workflow feature', () => {
  it('composes no workflow step, pipeline or trigger', () => {
    const result = composed([])
    expect(result.problems).toEqual([])
    const names = result.preset.pipelines.map((pipeline) => pipeline.name)
    expect(names.filter((name) => /workflow|transition/i.test(name))).toEqual([])
    expect(
      result.preset.pipelines
        .flatMap((pipeline) => flat(pipeline.steps))
        .filter((step) => step.startsWith('workflow.')),
    ).toEqual([])
    expect(JSON.stringify(result.preset.triggers)).not.toContain('workflow')
  })

  it('warns about a workflow module that is configured without the feature', () => {
    const modules = [...presetModuleConfig(options([])), { use: WORKFLOW_MODULE, config: { collections: {} } }]
    const result = checkPreset({ modules, features: [], collections: types })
    expect(result.warnings.map((warning) => warning.code)).toContain('preset/module-without-feature')
  })
})

describe('a preset with the workflow feature', () => {
  it('refuses the feature without the module entry', () => {
    const modules = withoutModule(presetModuleConfig(options(['workflow'])), WORKFLOW_MODULE)
    const result = checkPreset({ modules, features: ['workflow'], collections: types })
    expect(result.problems.map((problem) => problem.code)).toContain('preset/workflow-module-missing')
  })

  it('refuses the combination with trash when the module entry of workflow-default is missing', () => {
    const modules = withoutModule(presetModuleConfig(options(['workflow', 'trash'])), WORKFLOW_MODULE)
    const result = checkPreset({ modules, features: ['workflow', 'trash'], collections: types })
    expect(result.problems.map((problem) => problem.code)).toContain('preset/workflow-module-missing')
  })

  it('composes the transition, schedule, status and history pipelines per collection', () => {
    const result = composed(['workflow'])
    expect(result.problems).toEqual([])
    const names = result.preset.pipelines.map((pipeline) => pipeline.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'pageWorkflow',
        'pageWorkflowHistory',
        'transitionPagePublish',
        'transitionPageUnpublish',
        'transitionPageFinish',
        'transitionPageReopen',
        'scheduleTransitionPagePublish',
        'unscheduleTransitionPageUnpublish',
        'runScheduledPageTransition',
        'newsWorkflow',
        'transitionNewsPublish',
        'emitDueTransitions',
        'reassignWorkflowActor',
        'retryReassignWorkflowActor',
      ]),
    )
    expect(names).not.toContain('scheduleTransitionPageFinish')
    const triggers = JSON.stringify(result.preset.triggers)
    expect(triggers).toContain('POST /admin/pages/:id/transitions/publish')
    expect(triggers).toContain('PUT /admin/pages/:id/transitions/publish/schedule')
    expect(triggers).toContain('"event":"workflow.due"')
    expect(triggers).toContain('"cron":"* * * * *"')
  })

  it("requires the transition's permission on every route that runs, plans or removes it", () => {
    const result = composed(['workflow'])
    for (const name of ['transitionPagePublish', 'scheduleTransitionPagePublish', 'unscheduleTransitionPagePublish']) {
      expect(flat(stepsOf(result, name))).toContain('authz.require:pages.publish')
    }
    expect(flat(stepsOf(result, 'transitionPageFinish'))).toContain('authz.require:pages.write')
    expect(flat(stepsOf(result, 'pageWorkflow'))).toContain('authz.require:pages.manage')
  })

  it('runs the guard before every content write and removes the workflow rows with the document', () => {
    const result = composed(['workflow'])
    for (const name of ['createPage', 'updatePage']) {
      const steps = flat(stepsOf(result, name))
      const write = steps.findIndex((step) => /^content\.(create|update):pages/.test(step))
      expect(steps.indexOf('workflow.guard:pages')).toBeGreaterThan(-1)
      expect(steps.indexOf('workflow.guard:pages')).toBeLessThan(write)
    }
    const remove = flat(stepsOf(result, 'deletePage'))
    expect(remove.indexOf('workflow.remove:pages')).toBeGreaterThan(remove.indexOf('content.remove:pages'))
    const translation = flat(stepsOf(result, 'deletePageTranslation'))
    expect(translation.indexOf('workflow.guard:pages?write=removeTranslation')).toBeLessThan(
      translation.findIndex((step) => step.startsWith('content.removeTranslation:pages')),
    )
    expect(translation).toContain('workflow.remove:pages')
  })

  it('guards a restore the same way an update is, since a restore is an update', () => {
    const result = composed(['workflow', 'revisions'], {}, types)
    expect(flat(stepsOf(result, 'restorePageRevision'))).toContain('workflow.guard:pages')
  })

  it('guards a restore from the trash as one that brings the entry back live only for a caller who may', () => {
    const result = composed(['workflow', 'trash'])
    for (const [name, write] of [
      ['restorePageFromTrash', 'content.createWithId:pages'],
      ['restorePageTranslationFromTrash', 'content.update:pages'],
    ] as const) {
      const steps = flat(stepsOf(result, name))
      const guard = steps.indexOf('workflow.guard:pages?origin=trash')
      expect(guard, name).toBeGreaterThan(-1)
      expect(guard, name).toBeLessThan(steps.findIndex((step) => step.startsWith(write)))
      expect(steps, name).not.toContain('workflow.guard:pages')
      expect(
        steps.some((step) => step.includes('origin=import')),
        name,
      ).toBe(false)
    }
    expect(flat(stepsOf(result, 'updatePage'))).toContain('workflow.guard:pages')
    expect(flat(stepsOf(result, 'createPage'))).toContain('workflow.guard:pages')
  })

  it('leaves the restore from the trash without a guard of the workflow when the collection has no workflow', () => {
    const result = composed(['workflow', 'trash'], { workflow: { pages: false } })
    expect(flat(stepsOf(result, 'restorePageFromTrash')).some((step) => step.startsWith('workflow.guard'))).toBe(false)
  })

  it('records the revision of a scheduled run under the schedule author and of a manual one without it', () => {
    const result = composed(['workflow', 'revisions'])
    expect(flat(stepsOf(result, 'runScheduledPageTransition'))).toContain('revisions.record:pages?author=schedule')
    expect(flat(stepsOf(result, 'transitionPagePublish'))).toContain('revisions.record:pages')
    expect(flat(stepsOf(result, 'transitionPagePublish')).some((step) => step.includes('author='))).toBe(false)
  })

  it("composes a transition's tail exactly as the update of the same collection", () => {
    for (const features of [
      ['workflow'],
      ['workflow', 'revisions'],
      ['workflow', 'revisions', 'references', 'links'],
    ] satisfies Feature[][]) {
      const result = composed(features)
      const tail = (name: string): PresetEntry[] =>
        stepsOf(result, name).slice(stepsOf(result, name).findIndex(isAtomicGroup))
      const update = tail('updatePage').map((entry) =>
        isAtomicGroup(entry) ? { atomic: entry.atomic.filter((step) => /^(revisions|site)\./.test(step)) } : entry,
      )
      const transition = tail('transitionPagePublish').map((entry) =>
        isAtomicGroup(entry) ? { atomic: entry.atomic.filter((step) => /^(revisions|site)\./.test(step)) } : entry,
      )
      expect(transition).toEqual(update)
    }
  })
})

describe('compose checks of the workflow', () => {
  const own: Record<string, CollectionModel> = {
    pages: {
      kind: 'multi',
      fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, body: { type: 'json' }, status },
    },
    articles: {
      kind: 'multi',
      fields: {
        slug: { type: 'slug' },
        title: { type: 'text', localized: true },
        status: { type: 'enum', options: ['draft', 'legal', 'published'], required: true, localized: true },
      },
    },
  }
  const definition = {
    field: 'status',
    initial: 'draft',
    live: 'published',
    states: { legal: {} },
    transitions: {
      check: { from: 'draft', to: 'legal', permission: 'articles.write' },
      release: { from: 'legal', to: 'published', permission: 'articles.publish' },
    },
  }

  function problems(
    extra: Partial<PresetModuleConfigOptions>,
    collectionsUi: PresetModuleConfigOptions['collectionsUi'] = {},
  ): string[] {
    const modules = presetModuleConfig(
      options(['workflow'], { model: { types: own }, workflow: { articles: definition }, collectionsUi, ...extra }),
    )
    return checkPreset({ modules, features: ['workflow'], collections: own, collectionsUi }).problems.map(
      (problem) => `${problem.code}: ${problem.message}`,
    )
  }

  it('asks for a label in both languages for every state and transition without a built-in text', () => {
    const found = problems({})
    expect(found.filter((problem) => problem.startsWith('preset/workflow-label'))).toEqual([
      expect.stringContaining('states["legal"]'),
      expect.stringContaining('transitions["check"]'),
      expect.stringContaining('transitions["release"]'),
    ])
  })

  it('accepts the labels of both languages', () => {
    const labels = {
      workflowLabels: {
        states: { legal: { de: 'Rechtsprüfung', en: 'Legal review' } },
        transitions: { check: { de: 'Prüfen', en: 'Check' }, release: { de: 'Freigeben', en: 'Release' } },
      },
    }
    expect(problems({}, { articles: { ...labels } })).toEqual([])
  })

  it('names a label that lacks a language', () => {
    const labels = {
      workflowLabels: {
        states: { legal: { de: 'Rechtsprüfung' } },
        transitions: { check: { de: 'Prüfen', en: 'Check' }, release: { de: 'Freigeben', en: 'Release' } },
      },
    }
    const found = problems({}, { articles: { ...labels } })
    expect(found).toEqual([expect.stringContaining('states["legal"]')])
  })

  it('refuses a schedulable transition that requires a comment', () => {
    const asking = {
      ...definition,
      transitions: {
        ...definition.transitions,
        release: { ...definition.transitions.release, schedulable: true, comment: 'required' as const },
      },
    }
    expect(() =>
      problems(
        { workflow: { articles: asking } },
        {
          articles: {
            workflowLabels: {
              states: { legal: { de: 'Rechtsprüfung', en: 'Legal review' } },
              transitions: { check: { de: 'Prüfen', en: 'Check' }, release: { de: 'Freigeben', en: 'Release' } },
            },
          },
        },
      ),
    ).toThrow(/"release" is schedulable and requires a comment/)
  })

  it('refuses a collectionsUi workflow that names another live state than the definition', () => {
    const found = problems({}, { articles: { workflow: { field: 'status', live: 'legal', draft: 'draft' } } })
    expect(found.some((problem) => problem.startsWith('preset/workflow-ui-mismatch'))).toBe(true)
  })

  it('refuses a content type with a completeWhen of its own', () => {
    const types: Record<string, CollectionModel> = {
      ...own,
      pages: {
        kind: 'multi',
        fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, status },
        completeWhen: { field: 'status', equals: 'published' },
      },
    }
    const modules = presetModuleConfig(options(['workflow'], { model: { types }, workflow: { articles: false } }))
    const found = checkPreset({ modules, features: ['workflow'], collections: types }).problems
    expect(found.map((problem) => problem.code)).toContain('preset/workflow-complete-when')
  })

  it('warns when no role holds the permission of a transition', () => {
    const modules = presetModuleConfig(
      options(['workflow'], { roles: { roles: { editor: ['pages.write'] }, anonymous: [] } }),
    )
    const warnings = checkPreset({ modules, features: ['workflow'], collections: types }).warnings
    expect(
      warnings
        .filter((warning) => warning.code === 'preset/workflow-permission-unheld')
        .map((warning) => warning.message),
    ).toEqual(expect.arrayContaining([expect.stringContaining('"pages.publish"')]))
  })
})

describe('delivery and content config of the workflow', () => {
  it('sets the status field and live state of each routed workflow collection on delivery-static', () => {
    const modules = presetModuleConfig(options(['workflow', 'delivery', 'sanitizeSvg']))
    const delivery = effectiveModuleConfig(
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-delivery-static') ?? { use: '' },
    )
    expect(delivery).toMatchObject({ types: { pages: { statusField: 'status', publishedValue: 'published' } } })
  })

  it('leaves delivery-static as it was without the feature', () => {
    const modules = presetModuleConfig(options(['delivery', 'sanitizeSvg']))
    const delivery = effectiveModuleConfig(
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-delivery-static') ?? { use: '' },
    )
    expect(JSON.stringify(delivery)).not.toContain('statusField')
  })

  it('sets completeWhen on the live state of a collection whose status is localized', () => {
    const modules = presetModuleConfig(options(['workflow']))
    const content = effectiveModuleConfig(
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-content-default') ?? { use: '' },
    )
    expect(content).toMatchObject({ types: { pages: { completeWhen: { field: 'status', equals: 'published' } } } })
  })

  const finishedLive = { pages: { workflow: { field: 'status', live: 'finished', draft: 'draft' } } }
  const delivered = (modules: readonly ModuleEntry[]): unknown => {
    const config = effectiveModuleConfig(
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-delivery-static') ?? { use: '' },
    )
    return isRecord(config) ? config.types : undefined
  }

  it('gives delivery-static the live state of collectionsUi where there is no workflow definition', () => {
    const features: Feature[] = ['delivery', 'revisions', 'sanitizeSvg']
    expect(delivered(presetModuleConfig(options(features, { collectionsUi: finishedLive })))).toMatchObject({
      pages: { statusField: 'status', publishedValue: 'finished' },
    })
    const unchanged = delivered(presetModuleConfig(options(features)))
    expect(isRecord(unchanged) ? unchanged.pages : undefined).not.toHaveProperty('publishedValue')
  })

  it('reports a hand-written delivery-static entry that disagrees with collectionsUi without a workflow definition', () => {
    const features: Feature[] = ['delivery', 'sanitizeSvg']
    const composedModules = presetModuleConfig(options(features, { collectionsUi: finishedLive }))
    const handWritten = composedModules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-delivery-static'
        ? {
            use: entry.use,
            config: {
              ...boundaryCast<Record<string, unknown>>(effectiveModuleConfig(entry), 'json'),
              types: { pages: {} },
            },
          }
        : entry,
    )
    const codes = (modules: ModuleEntry[], collectionsUi?: typeof finishedLive): string[] =>
      checkPreset({
        modules,
        features,
        collections: types,
        ...(collectionsUi === undefined ? {} : { collectionsUi }),
      }).problems.map((problem) => problem.code)
    expect(codes(composedModules, finishedLive)).not.toContain('preset/delivery-live-differs')
    expect(codes(handWritten, finishedLive)).toContain('preset/delivery-live-differs')
    expect(codes(handWritten)).not.toContain('preset/delivery-live-differs')
  })

  const deliveryFeatures: Feature[] = ['delivery', 'sanitizeSvg']
  const replaced = (modules: readonly ModuleEntry[], use: string, change: Record<string, unknown>): ModuleEntry[] =>
    modules.map((entry) =>
      entry.use === use
        ? { use, config: { ...boundaryCast<Record<string, unknown>>(effectiveModuleConfig(entry), 'json'), ...change } }
        : entry,
    )
  const problemsOf = (
    modules: ModuleEntry[],
    features: Feature[],
    collectionsUi?: typeof finishedLive,
  ): ReturnType<typeof checkPreset>['problems'] =>
    checkPreset({ modules, features, collections: types, ...(collectionsUi === undefined ? {} : { collectionsUi }) })
      .problems
  const liveCodes = (problems: ReturnType<typeof checkPreset>['problems']): string[] =>
    problems
      .map((problem) => problem.code)
      .filter((code) => code === 'preset/delivery-live-differs' || code === 'preset/route-live-state-differs')
  const OFFLINE = /offline with the first start of a new build/

  it('reports a site route without the declared live state and says what goes offline', () => {
    const composedModules = presetModuleConfig(options(deliveryFeatures, { collectionsUi: finishedLive }))
    expect(liveCodes(problemsOf(composedModules, deliveryFeatures, finishedLive))).toEqual([])
    for (const liveWhen of [undefined, { status: 'published' }]) {
      const modules = replaced(composedModules, '@michaelthielemann/kestrel-site-default', {
        routes: { pages: { home: 'home', ...(liveWhen === undefined ? {} : { liveWhen }) } },
      })
      const problems = problemsOf(modules, deliveryFeatures, finishedLive)
      expect(liveCodes(problems)).toEqual(['preset/route-live-state-differs'])
      expect(problems.find((problem) => problem.code === 'preset/route-live-state-differs')?.message).toMatch(OFFLINE)
    }
  })

  it('accepts a site route without liveWhen where the live state is the default', () => {
    const modules = replaced(presetModuleConfig(options(deliveryFeatures)), '@michaelthielemann/kestrel-site-default', {
      routes: { pages: { home: 'home' } },
    })
    expect(liveCodes(problemsOf(modules, deliveryFeatures))).toEqual([])
  })

  it('says what goes offline when a delivery-static type disagrees with the declared live state', () => {
    const modules = replaced(
      presetModuleConfig(options(deliveryFeatures, { collectionsUi: finishedLive })),
      '@michaelthielemann/kestrel-delivery-static',
      { types: { pages: {} } },
    )
    expect(
      problemsOf(modules, deliveryFeatures, finishedLive).find(
        (problem) => problem.code === 'preset/delivery-live-differs',
      )?.message,
    ).toMatch(OFFLINE)
  })

  it('leaves the delivery comparison out when the workflow definition does not expand', () => {
    const features: Feature[] = ['workflow', ...deliveryFeatures]
    const broken = replaced(
      replaced(presetModuleConfig(options(features)), '@michaelthielemann/kestrel-delivery-static', {
        types: { pages: { statusField: 'status', publishedValue: 'finished' } },
      }),
      WORKFLOW_MODULE,
      { collections: { pages: 'missing' } },
    )
    const problems = problemsOf(broken, features)
    expect(problems.map((problem) => problem.code)).toContain('preset/workflow-definition')
    expect(liveCodes(problems)).toEqual([])
  })

  it('compares nothing about delivery while the delivery feature is off', () => {
    const composedModules = presetModuleConfig(options(deliveryFeatures, { collectionsUi: finishedLive }))
    const modules = replaced(
      replaced(composedModules, '@michaelthielemann/kestrel-delivery-static', { types: { pages: {} } }),
      '@michaelthielemann/kestrel-site-default',
      { routes: { pages: { home: 'home' } } },
    )
    expect(liveCodes(problemsOf(modules, ['sanitizeSvg'], finishedLive))).toEqual([])
  })

  it('reports a hand-written delivery-static or content-default entry that disagrees with the workflow about what is live', () => {
    const composedModules = presetModuleConfig(options(['workflow', 'delivery', 'sanitizeSvg']))
    const edited = (use: string, change: (types: Record<string, unknown>) => Record<string, unknown>): ModuleEntry[] =>
      composedModules.map((entry) => {
        if (entry.use !== use) return entry
        const config = effectiveModuleConfig(entry)
        if (!isRecord(config)) return entry
        return { use, config: { ...config, types: change(isRecord(config.types) ? { ...config.types } : {}) } }
      })
    const codes = (modules: ModuleEntry[]): string[] =>
      checkPreset({ modules, features: ['workflow', 'delivery', 'sanitizeSvg'], collections: types }).problems.map(
        (problem) => problem.code,
      )
    expect(codes(composedModules)).not.toContain('preset/workflow-delivery-differs')
    expect(codes(composedModules)).not.toContain('preset/workflow-complete-when-differs')
    expect(
      codes(
        edited('@michaelthielemann/kestrel-delivery-static', (found) => ({
          ...found,
          pages: { ...(isRecord(found.pages) ? found.pages : {}), publishedValue: 'online' },
        })),
      ),
    ).toContain('preset/workflow-delivery-differs')
    expect(codes(edited('@michaelthielemann/kestrel-delivery-static', (found) => ({ ...found, pages: {} })))).toContain(
      'preset/workflow-delivery-differs',
    )
    expect(
      codes(
        edited('@michaelthielemann/kestrel-content-default', (found) => ({
          ...found,
          pages: { ...(isRecord(found.pages) ? found.pages : {}), completeWhen: { field: 'status', equals: 'online' } },
        })),
      ),
    ).toContain('preset/workflow-complete-when-differs')
  })

  it('composes only the shared pipelines when every collection is left out', () => {
    const preset = definePreset({
      modules: presetModuleConfig(options(['workflow'], { workflow: { pages: false, news: false } })),
      features: ['workflow'],
      collections: types,
    })
    expect(preset.pipelines.map((pipeline) => pipeline.name)).toEqual(expect.arrayContaining(['emitDueTransitions']))
    expect(preset.pipelines.map((pipeline) => pipeline.name)).not.toContain('transitionPagePublish')
  })
})
