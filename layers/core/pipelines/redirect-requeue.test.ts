import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { checkPreset, definePreset } from './index'
import type { Feature, PresetStep } from './index'
import { presetModuleConfig } from './config'
import { allFeatures, allModules, fieldTypes, queuedFeatures, queuedModules } from './__fixtures__/golden-cases'
import { contentTypes } from '../../../playground/shared/model'

const REQUEUE = 'requeueRedirectCoverage'

function compose(features = allFeatures, modules: readonly { use: string; config?: unknown }[] = allModules) {
  const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes })
  return {
    steps: (name: string) => {
      const pipeline = preset.pipelines.find((candidate) => candidate.name === name)
      return pipeline === undefined ? undefined : pipelineSteps(pipeline.steps)
    },
    listening: (name: string) =>
      preset.triggers
        .filter((trigger) => trigger.pipeline === name)
        .map((trigger) => ('event' in trigger ? trigger.event : '')),
    emitting: (event: string) =>
      preset.pipelines
        .filter((pipeline) => pipelineSteps(pipeline.steps).includes(`events.emit:${event}`))
        .map((pipeline) => pipeline.name)
        .sort(),
  }
}

describe('definePreset re-rendering after a change of the redirects', () => {
  it('re-renders covered and redirected pages in one pipeline', () => {
    expect(compose().steps(REQUEUE)).toEqual([
      'delivery.markWithheld:redirected',
      'delivery.servedPaths',
      'redirects.coveredPaths',
      'delivery.markPaths',
    ])
  })

  it.each([
    ['with events delivered in the request', allFeatures, allModules],
    ['with the events queue', queuedFeatures, queuedModules],
  ])('listens only to the events of the pipelines that change redirects, %s', (_name, features, modules) => {
    const preset = compose(features, modules)
    expect(preset.listening(REQUEUE)).toEqual(['redirects.updated', 'redirects.autoRecorded', 'redirects.autoRemoved'])
    expect(preset.emitting('redirects.updated')).toEqual(['setRedirects'])
    expect(preset.emitting('redirects.autoRecorded')).toEqual(['refreshRedirects'])
    expect(preset.emitting('redirects.autoRemoved')).toEqual(['removeAutoRedirect'])
  })

  it('runs after every change without the audit feature too', () => {
    const preset = compose(['delivery', 'redirects'], allModules)
    expect(preset.steps('setRedirects')).toContain('events.emit:redirects.updated')
    expect(preset.steps('removeAutoRedirect')).toContain('events.emit:redirects.autoRemoved')
    expect(preset.steps('refreshRedirects')).toContain('events.emit:redirects.autoRecorded')
  })

  it('records no automatic redirect of a move in the audit log', () => {
    const audited = definePreset({
      modules: allModules,
      features: allFeatures,
      collections: contentTypes,
      fieldTypes,
      audit: { recordChanges: true },
    })
    const events = audited.triggers
      .filter((trigger) => trigger.pipeline === 'auditRedirects')
      .map((trigger) => ('event' in trigger ? trigger.event : ''))
    expect(events).toEqual(['redirects.updated', 'redirects.autoRemoved'])
  })

  it('is not composed without delivery, and no redirect event is raised for it', () => {
    const preset = compose(['redirects'], allModules)
    expect(preset.steps(REQUEUE)).toBeUndefined()
    for (const event of ['redirects.updated', 'redirects.autoRecorded', 'redirects.autoRemoved'])
      expect(preset.emitting(event), event).toEqual([])
  })
})

describe('definePreset writing redirects.json', () => {
  it.each([
    ['with events delivered in the request', allFeatures, allModules],
    ['with the events queue', queuedFeatures, queuedModules],
  ])(
    'writes a change an admin makes before the answer, and that of a moved page on request, %s',
    (_name, features, modules) => {
      const preset = compose(features, modules)
      for (const [name, write] of [
        ['setRedirects', 'content.set:redirects'],
        ['removeAutoRedirect', 'redirects.removeAuto'],
      ] as const) {
        const steps = preset.steps(name) ?? []
        const written = steps.findIndex((step) => step.startsWith(write))
        expect(written, name).toBeGreaterThan(-1)
        expect(steps.indexOf('redirects.export'), name).toBeGreaterThan(written)
      }
      expect(preset.steps('pathsMovedRedirects')).toEqual(['redirects.recordMoves', 'redirects.requestRefresh'])
      expect(preset.listening('refreshRedirects')).toEqual(['', 'redirects.stale', 'delivery.pathsChanged'])
    },
  )

  it('raises the event before it writes the file, so a run that ended in between raises it again', () => {
    const steps = compose().steps('refreshRedirects') ?? []
    expect(steps.indexOf('events.emit:redirects.autoRecorded')).toBeGreaterThan(steps.indexOf('redirects.skipCurrent'))
    expect(steps.indexOf('events.emit:redirects.autoRecorded')).toBeLessThan(steps.indexOf('redirects.export'))
  })

  it('takes another cron for the pipeline that makes up for a failed write', () => {
    const preset = definePreset({
      modules: allModules,
      features: allFeatures,
      collections: contentTypes,
      fieldTypes,
      schedules: { refreshRedirects: '*/10 * * * *' },
    })
    expect(preset.triggers).toContainEqual({ cron: '*/10 * * * *', pipeline: 'refreshRedirects' })
  })
})

describe('definePreset publishing the redirect of a moved page after its delivery', () => {
  const ASKING = 'delivery.deliveredPaths'
  const LISTING = new Set(['redirects.export', 'redirects.skipCurrent', 'redirects.render', 'redirects.listAuto'])
  const WAITING = [
    'listAutoRedirects',
    'publishAllPages',
    'refreshRedirects',
    'removeAutoRedirect',
    'renderRedirects',
    'setRedirects',
  ]
  const listings = (features: readonly Feature[], modules: readonly { use: string; config?: unknown }[]) =>
    definePreset({ modules, features, collections: contentTypes, fieldTypes })
      .pipelines.map(({ name, steps }) => ({ name, steps: pipelineSteps(steps) }))
      .filter(({ steps }) => steps.some((step) => LISTING.has(step)))
      .map(({ name, steps }) => ({
        name,
        asksAt: steps.indexOf(ASKING),
        listsAt: steps.findIndex((step) => LISTING.has(step)),
      }))
  const notWaiting = (modules: readonly { use: string; config?: unknown }[]) =>
    modules.map((entry) => (entry.use === '@michaelthielemann/kestrel-redirects-default' ? { use: entry.use } : entry))

  it.each([
    ['with events delivered in the request', allFeatures, allModules],
    ['with the events queue', queuedFeatures, queuedModules],
  ])('asks what is delivered in front of every list of redirects, %s', (_name, features, modules) => {
    const found = listings(features, modules)
    expect(found.map(({ name }) => name).sort()).toEqual(WAITING)
    for (const { name, asksAt, listsAt } of found) {
      expect(asksAt, name).toBeGreaterThan(-1)
      expect(asksAt, name).toBeLessThan(listsAt)
    }
  })

  it.each([
    ['a module list that does not switch it on', allFeatures, notWaiting(allModules)],
    ['a site without delivery', ['redirects'] satisfies Feature[], allModules],
  ])('composes neither the step nor its trigger for %s', (_name, features, modules) => {
    const found = listings(features, modules)
    expect(found.length).toBeGreaterThan(0)
    for (const { name, asksAt } of found) expect(asksAt, name).toBe(-1)
    expect(compose(features, modules).listening('refreshRedirects')).toEqual(['', 'redirects.stale'])
  })
})

describe('presetModuleConfig redirectedFiles', () => {
  const configFor = (redirectedFiles?: 'keep' | 'remove') =>
    presetModuleConfig({
      dataDir: '/data',
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: {} },
      model: { types: contentTypes },
      features: ['delivery', 'sanitizeSvg'],
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'hash' },
      fieldTypes,
      ...(redirectedFiles === undefined ? {} : { redirectedFiles }),
    }).find((entry) => entry.use === '@michaelthielemann/kestrel-delivery-static')

  it('passes the switch to delivery-static as a setting of the project', () => {
    expect(configFor('remove')?.config).toMatchObject({ redirectedFiles: 'remove' })
  })

  it("leaves the module's own default without the option", () => {
    const entry = configFor()
    expect(entry?.config ?? {}).not.toHaveProperty('redirectedFiles')
    expect(entry?.defaults?.values ?? {}).not.toHaveProperty('redirectedFiles')
  })
})

describe('definePreset overriding a pipeline that changes redirects', () => {
  const base = { modules: allModules, features: allFeatures, collections: contentTypes, fieldTypes }
  const composed = definePreset(base).pipelines

  const findings = (name: string, change: (steps: readonly PresetStep[]) => readonly unknown[]) => {
    const own = composed.find((pipeline) => pipeline.name === name)
    if (own === undefined) throw new Error(`no pipeline ${name}`)
    const overrides = {
      [name]: boundaryCast<PresetStep[]>(
        own.steps.flatMap((entry): readonly unknown[] =>
          typeof entry === 'string'
            ? change([boundaryCast<PresetStep>(entry, 'host')])
            : [{ atomic: change(boundaryCast<PresetStep[]>(entry.atomic, 'host')) }],
        ),
        'host',
      ),
    }
    return checkPreset({ ...base, overrides }).problems.filter((problem) => problem.pipeline === name)
  }

  describe.each([
    ['setRedirects', 'redirects.updated'],
    ['refreshRedirects', 'redirects.autoRecorded'],
    ['removeAutoRedirect', 'redirects.autoRemoved'],
  ])('%s', (name, event) => {
    const emit = `events.emit:${event}`

    it.each([
      ['keeps the relay but drops the event', (steps: readonly PresetStep[]) => steps.filter((step) => step !== emit)],
      [
        'raises another event instead',
        (steps: readonly PresetStep[]) => steps.map((step) => (step === emit ? 'events.emit:project.changed' : step)),
      ],
      [
        'drops the event and the relay',
        (steps: readonly PresetStep[]) => steps.filter((step) => step !== emit && step !== 'events.relay'),
      ],
    ])('is reported, naming the event, when the override %s', (_how, change) => {
      const watched = findings(name, change).filter((problem) => problem.code === 'preset/override-drops-watched-emit')
      expect(watched.map((problem) => problem.message)).toEqual([expect.stringContaining(`"${emit}"`)])
    })

    it('is not reported while the override keeps the event', () => {
      expect(findings(name, (steps) => steps)).toEqual([])
    })
  })
})
