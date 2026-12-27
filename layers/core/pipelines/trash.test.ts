import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { goldenCases } from './__fixtures__/golden-cases'
import { checkPreset, definePreset, presetSchemas } from './index'
import { DEFAULT_COLLECTIONS } from './collections'
import type { CollectionModel } from './collections'
import type { Feature, Preset, PresetOptions, PresetStep } from './index'

const CONTENT = '@michaelthielemann/kestrel-content-default'

type ModuleList = { use: string; config?: unknown }[]

function modulesFor(
  content: { use: string; config?: unknown } = { use: CONTENT, config: { trashRetentionDays: 30 } },
  extra: ModuleList = [],
): ModuleList {
  return [
    { use: '@michaelthielemann/kestrel-authn-multi' },
    { use: '@michaelthielemann/kestrel-authz-roles' },
    content,
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
    { use: '@michaelthielemann/kestrel-events-inmemory' },
    { use: '@michaelthielemann/kestrel-ratelimit-memory' },
    { use: '@michaelthielemann/kestrel-events-direct' },
    ...extra,
  ]
}

const REVISIONS: ModuleList = [{ use: '@michaelthielemann/kestrel-revisions-default' }]
const REFERENCES: ModuleList = [{ use: '@michaelthielemann/kestrel-references-default' }]
const collections = {
  news: { kind: 'multi', fields: { title: { type: 'text' }, body: { type: 'text', localized: true } } },
} as const

const DELIVERY: ModuleList = [
  { use: '@michaelthielemann/kestrel-renderer-nuxt' },
  {
    use: '@michaelthielemann/kestrel-delivery-static',
    config: { types: { pages: {} }, dependencies: { render: 'background', rendererReadsDocument: true } },
  },
]

function presetOf(features: readonly Feature[], over: Partial<PresetOptions> = {}): Preset {
  const extra = [
    ...(features.includes('revisions') ? REVISIONS : []),
    ...(features.includes('delivery') ? DELIVERY : []),
    ...(features.includes('references') ? REFERENCES : []),
  ]
  return definePreset({ modules: modulesFor(undefined, extra), features: [...features], ...over })
}

function stepsOf(preset: Preset, name: string): unknown {
  return preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
}

describe('trash feature', () => {
  it('catches a delete in the same atomic group as the removal', () => {
    const preset = presetOf(['trash'])
    expect(stepsOf(preset, 'deletePage')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.delete',
      {
        atomic: [
          'content.expect:pages?optional',
          'content.trash:pages',
          'content.remove:pages',
          'site.indexPath:pages',
        ],
      },
      'site.announcePaths',
      'events.emit:page.deleted',
      'events.relay',
    ])
  })

  it('leaves a delete alone without the feature', () => {
    expect(JSON.stringify(stepsOf(presetOf([]), 'deletePage'))).not.toContain('content.trash')
    expect(stepsOf(presetOf([]), 'listPagesTrash')).toBeUndefined()
  })

  it('lists the trash for writers and restores through the import steps under the old id', () => {
    const preset = presetOf(['trash'])
    expect(stepsOf(preset, 'listPagesTrash')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'authz.keepFields:pages',
      'content.listTrash:pages',
    ])
    const restore = JSON.stringify(stepsOf(preset, 'restorePageFromTrash'))
    for (const step of [
      'content.loadTrash:pages?kind=document',
      'content.planImport:pages',
      'site.planImport:pages',
      'content.requireRestorable:pages?liveField=status&live=published',
      'content.createWithId:pages',
      'content.dropTrash:pages',
      'events.emit:page.restoredFromTrash',
    ])
      expect(restore).toContain(step)
    expect(restore.indexOf('content.requireRestorable')).toBeLessThan(restore.indexOf('content.createWithId'))
    expect(restore).not.toContain('content.create:pages')
  })

  it('looks for what the checks and the cleaning behind it would refuse directly before it asks, in the texts in HTML too', () => {
    const types: Record<string, CollectionModel> = {
      talks: {
        kind: 'multi',
        fields: {
          title: { type: 'text', localized: true },
          description: { type: 'richtext' },
          note: { type: 'richtext', localized: true },
        },
      },
    }
    const modules = modulesFor().map((entry) =>
      entry.use.endsWith('validate-jsonschema')
        ? { ...entry, config: { schemas: presetSchemas({ features: [], collections: types }) } }
        : entry,
    )
    const preset = definePreset({ modules, features: ['trash'], collections: types })
    for (const name of ['restoreTalksFromTrash', 'restoreTalksTranslationFromTrash']) {
      const steps = preset.pipelines.flatMap((pipeline) =>
        pipeline.name === name ? pipelineSteps(pipeline.steps) : [],
      )
      const asking = steps.findIndex((step) => step.startsWith('content.requireRestorable:talks'))
      expect(steps[asking - 1]).toBe('validate.findUnrestorable:talks?html=description,note')
      expect(steps.slice(asking)).toEqual(
        expect.arrayContaining([
          'validate.sanitizeHtml:description?origin=trash',
          'validate.sanitizeHtml:note?origin=trash',
        ]),
      )
    }
    expect(JSON.stringify(stepsOf(presetOf(['trash']), 'restorePageFromTrash'))).toContain(
      '"validate.findUnrestorable:pages","content.requireRestorable:pages',
    )
  })

  it('looks for nothing where no step behind the question can refuse a value', () => {
    const preset = presetOf(['trash'], {
      collections: { notes: { kind: 'multi', fields: { title: { type: 'text' } } } },
    })
    expect(JSON.stringify(preset.pipelines)).not.toContain('validate.findUnrestorable:notes')
  })

  it('checks what the trash brings back without the bounds, and what any other pipeline writes with them', () => {
    const judged = new Map<boolean, Set<string>>([
      [true, new Set()],
      [false, new Set()],
    ])
    for (const { preset } of goldenCases) {
      for (const { name, steps } of preset().pipelines) {
        const checks = pipelineSteps(steps).filter((step) => step.startsWith('validate.check:'))
        for (const step of checks) judged.get(step.endsWith('?origin=trash'))?.add(name)
      }
    }
    const stored = [...(judged.get(true) ?? [])]
    expect(stored).toEqual(expect.arrayContaining(['restorePageFromTrash', 'restorePageTranslationFromTrash']))
    expect(stored.filter((name) => !/^restore\w+FromTrash$/.test(name))).toEqual([])
    const input = [...(judged.get(false) ?? [])]
    expect(input).toEqual(expect.arrayContaining(['createPage', 'updatePage', 'restorePageRevision']))
    expect(input.filter((name) => name.endsWith('FromTrash'))).toEqual([])
  })

  it('changes nothing else of the checks a create or an update makes', () => {
    const presets = goldenCases
      .map(({ preset }) => preset())
      .filter(({ pipelines }) => pipelines.some(({ name }) => name === 'restorePageFromTrash'))
    expect(presets.length).toBeGreaterThan(0)
    for (const { pipelines } of presets) {
      const checksOf = (name: string) =>
        pipelineSteps(pipelines.find((pipeline) => pipeline.name === name)?.steps ?? []).filter((step) =>
          /^(?:validate\.(?!findUnrestorable:)|sanitize|references\.check)/.test(step),
        )
      const unbounded = (steps: string[]) =>
        steps.map((step) => (/^(?:validate|references)\./.test(step) ? `${step}?origin=trash` : step))
      expect(checksOf('restorePageFromTrash')).toEqual(unbounded(checksOf('createPage')))
      expect(checksOf('restorePageTranslationFromTrash')).toEqual(unbounded(checksOf('updatePage')))
    }
  })

  it('names what a restored entry refers to although it is gone, and leaves what is used in the trash when somebody empties it', () => {
    const references = { use: '@michaelthielemann/kestrel-references-default' }
    const stepsWith = (features: Feature[], name: string) =>
      pipelineSteps(
        presetOf(features, { modules: modulesFor(undefined, [references]) }).pipelines.find(
          (pipeline) => pipeline.name === name,
        )?.steps ?? [],
      )
    const restoring = stepsWith(['references', 'trash'], 'restorePageFromTrash')
    expect(restoring.indexOf('references.nameMissing:pages')).toBeGreaterThan(
      restoring.indexOf('content.dropTrash:pages'),
    )
    expect(stepsWith(['trash'], 'restorePageFromTrash')).not.toContain('references.nameMissing:pages')
    for (const [name, select] of [
      ['purgePagesTrash', 'content.selectTrash:pages'],
      ['emptyPagesTrash', 'content.selectAllTrash:pages'],
    ] as const) {
      const steps = stepsWith(['references', 'trash'], name)
      expect(steps[steps.indexOf(select) + 1], name).toBe('references.dropReferenced:pages')
    }
    expect(stepsWith(['references', 'trash'], 'purgeExpiredTrash')).not.toContain('references.dropReferenced:pages')
  })

  it('cleans what the trash holds as stored content, so that no link address in it is corrected', () => {
    const withNotes: Record<string, CollectionModel> = {
      ...DEFAULT_COLLECTIONS,
      notes: { kind: 'multi', fields: { text: { type: 'richtext' } } },
    }
    const modules = modulesFor().map((entry) =>
      entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
        ? { ...entry, config: { schemas: presetSchemas({ features: ['trash'], collections: withNotes }) } }
        : entry,
    )
    const preset = presetOf(['trash'], { collections: withNotes, modules })
    const cleaning = (name: string) =>
      pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? []).filter((step) =>
        step.startsWith('validate.sanitize'),
      )
    expect(cleaning('restorePageFromTrash')).toEqual(['validate.sanitize:pages.body?origin=trash'])
    expect(cleaning('restoreNotesFromTrash')).toEqual(['validate.sanitizeHtml:text?origin=trash'])
    expect(cleaning('createPage')).toEqual(['validate.sanitize:pages.body'])
    expect(cleaning('createNotes')).toEqual(['validate.sanitizeHtml:text'])
  })

  it('names the argument a restore pipeline of the project leaves out where it cleans', () => {
    const composed = pipelineSteps(
      presetOf(['trash']).pipelines.find(({ name }) => name === 'restorePageFromTrash')?.steps ?? [],
    )
    const own = composed.map((step): PresetStep =>
      boundaryCast<PresetStep>(step.replace(/^(validate\.sanitize:pages\.body)\?origin=trash$/, '$1'), 'host'),
    )
    expect(() => presetOf(['trash'], { overrides: { restorePageFromTrash: own } })).toThrow(
      'runs "validate.sanitize:pages.body" without the argument; write "validate.sanitize:pages.body?origin=trash"',
    )
  })

  it('names the argument a pipeline of the project leaves out where it brings an older version back', () => {
    const composed =
      presetOf(['revisions', 'references']).pipelines.find(({ name }) => name === 'restorePageRevision')?.steps ?? []
    const own = composed.map((entry) =>
      typeof entry === 'string' || !('atomic' in entry)
        ? entry
        : { atomic: entry.atomic.map((step) => step.replace(/^(references\.check:pages)\?origin=revision$/, '$1')) },
    )
    expect(() =>
      presetOf(['revisions', 'references'], {
        overrides: { restorePageRevision: boundaryCast<PresetStep[]>(own, 'host') },
      }),
    ).toThrow(
      'runs "references.check:pages" without the argument; write "references.check:pages?origin=revision", which takes the value as what the older version holds, not as new input',
    )
  })

  it('leaves a check the project adds to a save or a restore as the project wrote it', () => {
    const own = 'validate.check:pages.subtitle'
    const patched = (...names: ('createPage' | 'restorePageFromTrash')[]) =>
      presetOf(['trash'], {
        patches: names.map((pipeline) => ({
          pipeline,
          steps: [own],
          at: 'after',
          anchor: 'authz.require:pages.write',
        })),
      })
    const restoreOf = (preset: Preset) =>
      pipelineSteps(preset.pipelines.find(({ name }) => name === 'restorePageFromTrash')?.steps ?? [])
    expect(JSON.stringify(stepsOf(patched('createPage'), 'createPage'))).toContain(own)
    expect(restoreOf(patched('createPage')).filter((step) => step.startsWith(own))).toEqual([])
    expect(restoreOf(patched('createPage', 'restorePageFromTrash')).filter((step) => step.startsWith(own))).toEqual([
      own,
    ])
  })

  it('raises its own event, which the restore of a revision does not share', () => {
    const preset = presetOf(['trash', 'revisions', 'delivery'])
    const producers = new Map<string, string[]>()
    for (const pipeline of preset.pipelines) {
      for (const step of pipelineSteps(pipeline.steps)) {
        if (!step.startsWith('events.emit:')) continue
        const event = step.slice('events.emit:'.length)
        if (event.endsWith('.restored') || event.endsWith('.restoredFromTrash'))
          producers.set(event, [...(producers.get(event) ?? []), pipeline.name])
      }
    }
    expect(producers.get('page.restored')).toEqual(['restorePageRevision'])
    expect(producers.get('page.restoredFromTrash')).toEqual(['restorePageFromTrash'])
  })

  it('lets delivery and the dependents react to a restore from the trash', () => {
    const preset = presetOf(['trash', 'delivery'])
    const reacts = (event: string, pipeline: string) =>
      preset.triggers.some((trigger) => 'event' in trigger && trigger.event === event && trigger.pipeline === pipeline)
    expect(reacts('page.restoredFromTrash', 'publishPage')).toBe(true)
    expect(reacts('page.restoredFromTrash', 'pageDependents')).toBe(true)
    expect(reacts('page.restored', 'publishPage')).toBe(false)
  })

  it('composes no restore trigger for a collection whose trash pipeline is excluded', () => {
    const preset = presetOf(['trash', 'delivery'], { exclude: ['restorePageFromTrash'] })
    expect(preset.triggers.some((trigger) => 'event' in trigger && trigger.event === 'page.restoredFromTrash')).toBe(
      false,
    )
  })

  it('asks before a document comes back live only when the collection has a workflow', () => {
    const withWorkflow = JSON.stringify(stepsOf(presetOf(['trash']), 'restorePageFromTrash'))
    expect(withWorkflow).toContain('content.requireRestorable:pages?liveField=status&live=published')
    const plain = presetOf(['trash'], {
      collections: { notes: { kind: 'multi', fields: { title: { type: 'text' } } } },
    })
    const restore = JSON.stringify(
      plain.pipelines
        .filter((pipeline) => pipeline.name.includes('FromTrash'))
        .map((pipeline) => [pipeline.name, pipeline.steps]),
    )
    expect(restore).toContain('"content.requireRestorable:notes"')
  })

  it('judges the public address of a restored entry only where the collection has one and a state to fall back to', () => {
    const fields: CollectionModel['fields'] = {
      title: { type: 'text', localized: true },
      slug: { type: 'slug' },
      status: { type: 'enum', options: ['draft', 'published'] },
    }
    const preset = presetOf(['trash'], {
      collections: {
        ...DEFAULT_COLLECTIONS,
        pages: { kind: 'multi', fields },
        routed: { kind: 'multi', mount: true, fields },
        plain: { kind: 'multi', fields },
      },
    })
    const restoring = (name: string) =>
      JSON.stringify([
        stepsOf(preset, `restore${name}FromTrash`),
        stepsOf(preset, `restore${name}TranslationFromTrash`),
      ])
    const question = '?liveField=status&live=published&initial=draft&address=slug'
    const judge = '?status=published&initial=draft&origin=trash&address=slug'
    for (const [name, type] of [
      ['Page', 'pages'],
      ['Routed', 'routed'],
    ] as const) {
      expect(restoring(name).split(`content.requireRestorable:${type}${question}`)).toHaveLength(3)
      expect(restoring(name).split(`content.complete:${type}${judge}`)).toHaveLength(3)
    }
    expect(restoring('Plain')).toContain('content.complete:plain?status=published&initial=draft&origin=trash')
    expect(restoring('Plain')).not.toContain('address=')
  })

  it('does not judge the public address of a collection whose route needs no translated fields', () => {
    const fields: CollectionModel['fields'] = {
      title: { type: 'text', localized: true },
      slug: { type: 'slug' },
      status: { type: 'enum', options: ['draft', 'published'] },
    }
    const site = {
      use: '@michaelthielemann/kestrel-site-default',
      config: { routes: { pages: { home: 'home', requireTranslatedFields: false }, routed: { mount: true } } },
    }
    const preset = definePreset({
      modules: modulesFor(undefined, [site]),
      features: ['trash'],
      collections: {
        ...DEFAULT_COLLECTIONS,
        pages: { kind: 'multi', fields },
        routed: { kind: 'multi', mount: true, fields },
      },
    })
    const restoring = (name: string) =>
      JSON.stringify([
        stepsOf(preset, `restore${name}FromTrash`),
        stepsOf(preset, `restore${name}TranslationFromTrash`),
      ])

    expect(
      restoring('Page').split('content.requireRestorable:pages?liveField=status&live=published&initial=draft"'),
    ).toHaveLength(3)
    expect(restoring('Page').split('content.complete:pages?status=published&initial=draft&origin=trash"')).toHaveLength(
      3,
    )
    expect(restoring('Page')).not.toContain('address=')
    expect(restoring('Routed').split('address=slug')).toHaveLength(5)
  })

  it('asks before an entry of a served collection without a workflow comes back, and before a translation does', () => {
    const mounted = presetOf(['trash'], {
      collections: {
        ...DEFAULT_COLLECTIONS,
        notes: {
          kind: 'multi',
          mount: true,
          fields: { title: { type: 'text', localized: true }, slug: { type: 'slug', localized: true } },
        },
      },
    })
    const restore = (name: string) => JSON.stringify(stepsOf(mounted, name))
    expect(restore('restoreNotesFromTrash')).toContain('content.requireRestorable:notes?always=true')
    expect(restore('restoreNotesTranslationFromTrash')).toContain('content.requireRestorable:notes?always=true')
  })

  it('clears the recorded deleter when a user is deleted', () => {
    const preset = presetOf(['trash'])
    expect(stepsOf(preset, 'anonymizeTrashActor')).toEqual(['content.anonymizeTrashActor'])
    expect(preset.triggers).toContainEqual({ event: 'user.deleted', pipeline: 'anonymizeTrashActor' })
  })

  it('makes deleting for good, and emptying, need the delete permission', () => {
    const preset = presetOf(['trash'])
    for (const name of ['purgePagesTrash', 'emptyPagesTrash'])
      expect(JSON.stringify(stepsOf(preset, name))).toContain('authz.require:pages.delete')
  })

  it('takes the version history along on a final delete only when revisions are recorded', () => {
    expect(JSON.stringify(stepsOf(presetOf(['trash']), 'purgePagesTrash'))).not.toContain('revisions.removeTrashed')
    const withHistory = presetOf(['trash', 'revisions'])
    for (const name of ['purgePagesTrash', 'emptyPagesTrash', 'purgeExpiredTrash']) {
      expect(stepsOf(withHistory, name)).toEqual(
        expect.arrayContaining([{ atomic: ['revisions.removeTrashed:pages', 'content.purgeTrash:pages'] }]),
      )
    }
  })

  it('keeps the history of a delete in the trash instead of removing it', () => {
    const withHistory = JSON.stringify(stepsOf(presetOf(['trash', 'revisions']), 'deletePage'))
    expect(withHistory).toContain('content.trash:pages')
    expect(withHistory).not.toContain('revisions.remove:pages')
    expect(JSON.stringify(stepsOf(presetOf(['revisions']), 'deletePage'))).toContain('revisions.remove:pages')
  })

  it('routes the trash below /admin/<collection>/trash and purges expired entries every night', () => {
    const triggers = presetOf(['trash']).triggers
    expect(triggers).toEqual(
      expect.arrayContaining([
        { http: 'GET /admin/pages/trash', pipeline: 'listPagesTrash' },
        { http: 'POST /admin/pages/trash/purge', pipeline: 'purgePagesTrash' },
        { http: 'POST /admin/pages/trash/empty', pipeline: 'emptyPagesTrash' },
        { http: 'POST /admin/pages/trash/:entry/restore', pipeline: 'restorePageFromTrash' },
        { cron: '55 4 * * *', pipeline: 'purgeExpiredTrash' },
      ]),
    )
  })

  it('takes removed translations into the trash and restores them with the update steps', () => {
    const preset = presetOf(['trash'], { collections })
    expect(JSON.stringify(stepsOf(preset, 'deleteNewsTranslation'))).toContain('content.trashTranslation:news')
    const restore = JSON.stringify(stepsOf(preset, 'restoreNewsTranslationFromTrash'))
    expect(restore).toContain('content.loadTrash:news?kind=translation')
    expect(restore).toContain('content.update:news')
    expect(restore).toContain('content.dropTrash:news')
    expect(preset.triggers).toContainEqual({
      http: 'POST /admin/news/trash/:entry/restore-translation',
      pipeline: 'restoreNewsTranslationFromTrash',
    })
  })

  it('requires expectedUpdatedAt on the translation restore, like every content write', () => {
    const steps = pipelineSteps(
      presetOf(['trash'], { collections }).pipelines.find(
        (pipeline) => pipeline.name === 'restoreNewsTranslationFromTrash',
      )?.steps ?? [],
    )
    expect(steps.filter((step) => step.startsWith('content.update:'))).toEqual([
      'content.update:news?expectedUpdatedAt=required&origin=trash',
    ])
  })
})

describe('trash feature checks', () => {
  const modulesWithout: ModuleList = modulesFor({ use: CONTENT })

  it('refuses the feature when content-default has no trashRetentionDays', () => {
    const { problems } = checkPreset({ modules: modulesWithout, features: ['trash'] })
    expect(problems.map((problem) => problem.code)).toContain('preset/trash-needs-retention')
    expect(() => definePreset({ modules: modulesWithout, features: ['trash'] })).toThrow(
      'feature "trash" needs "trashRetentionDays"',
    )
  })

  it('warns about a retention without the feature, because deleting then still removes for good', () => {
    const { warnings } = checkPreset({ modules: modulesFor(), features: [] })
    expect(warnings.map((warning) => warning.code)).toContain('preset/trash-retention-without-feature')
  })

  it('is silent when the feature and the retention come together', () => {
    const { problems, warnings } = checkPreset({ modules: modulesFor(), features: ['trash'] })
    expect(problems.filter((problem) => problem.code.startsWith('preset/trash'))).toEqual([])
    expect(warnings.filter((warning) => warning.code.startsWith('preset/trash'))).toEqual([])
  })

  it('refuses the feature when no multi collection is left to catch', () => {
    const { problems } = checkPreset(
      boundaryCast<PresetOptions>(
        { modules: modulesFor(), features: ['trash'], collections: { site: { kind: 'single', fields: {} } } },
        'json',
      ),
    )
    expect(problems.map((problem) => problem.code)).toContain('preset/trash-without-collection')
  })

  it('reports an override that drops the trash step of a delete', () => {
    const { problems } = checkPreset({
      modules: modulesFor(),
      features: ['trash'],
      overrides: {
        deletePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.delete',
          { atomic: ['content.remove:pages'] },
          'events.emit:page.deleted',
        ],
      },
    })
    expect(problems.map((problem) => problem.code)).toContain('preset/override-drops-write-companion')
  })
})
