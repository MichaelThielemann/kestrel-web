import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { configSchema as replicationSqliteConfig } from '@michaelthielemann/kestrel-replication-sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkPreset,
  definePreset,
  delaysFor,
  lanesFor,
  referenceSchemas,
  presetSchemas,
  relayPipelinesFor,
  reservedCollectionNames,
} from './index'
import type { PresetOptions } from './index'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'
import { DEFAULT_COLLECTIONS } from './collections'

function options(raw: unknown): PresetOptions {
  return boundaryCast<PresetOptions>(raw, 'json')
}

const baseModules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const eventsBus = '@michaelthielemann/kestrel-events-inmemory'

describe('collection names the server answers itself', () => {
  it.each(['ready', 'limits'])("refuses the collection %s, which the server's own route answers", (name) => {
    for (const kind of ['single', 'multi'] as const) {
      const testOptions: PresetOptions = {
        modules: baseModules,
        features: [],
        unlimitedLogin: true,
        collections: { [name]: { kind, fields: {} } },
      }
      const { problems, warnings } = checkPreset(testOptions)
      expect(problems.map((problem) => problem.code)).toEqual(['preset/collection-name-reserved'])
      expect(problems[0]?.message).toBe(
        `preset: collection name "${name}" is reserved: the server answers GET /${name} itself, before the collection's route is reached`,
      )
      expect(warnings).toEqual([])
      expect(reservedCollectionNames().has(name)).toBe(true)
      expect(() => definePreset(testOptions)).toThrow(`collection name "${name}" is reserved`)
    }
  })

  it('does not warn about an ordinary collection name', () => {
    const { warnings } = checkPreset({
      modules: baseModules,
      features: [],
      unlimitedLogin: true,
      collections: { news: { kind: 'multi', fields: {} } },
    })
    expect(warnings).toEqual([])
  })
})

describe('checkPreset parity with definePreset', () => {
  it('collects the same message definePreset throws, for an invalid collection name', () => {
    const testOptions: PresetOptions = {
      modules: baseModules,
      features: [],
      collections: { 'Bad-Name': { kind: 'single', fields: {} } },
    }
    expect(() => definePreset(testOptions)).toThrow()
    let thrown: string | undefined
    try {
      definePreset(testOptions)
    } catch (err) {
      thrown = err instanceof Error ? err.message : String(err)
    }
    const { problems } = checkPreset(testOptions)
    expect(problems[0]?.code).toBe('preset/collection-name-invalid')
    expect(problems[0]?.message).toBe(thrown)
  })

  it('collects the same message definePreset throws, for a reserved collection name', () => {
    const testOptions: PresetOptions = {
      modules: baseModules,
      features: [],
      collections: { media: { kind: 'single', fields: {} } },
    }
    let thrown: string | undefined
    try {
      definePreset(testOptions)
    } catch (err) {
      thrown = err instanceof Error ? err.message : String(err)
    }
    const { problems } = checkPreset(testOptions)
    expect(problems[0]?.code).toBe('preset/collection-name-reserved')
    expect(problems[0]?.message).toBe(thrown)
  })

  it('collects the same message definePreset throws, for a missing event bus', () => {
    const modules = baseModules.filter((m) => m.use !== eventsBus)
    const testOptions: PresetOptions = { modules, features: [] }
    let thrown: string | undefined
    try {
      definePreset(testOptions)
    } catch (err) {
      thrown = err instanceof Error ? err.message : String(err)
    }
    const { problems } = checkPreset(testOptions)
    expect(problems.map((p) => p.code)).toContain('preset/missing-event-bus')
    expect(problems.find((p) => p.code === 'preset/missing-event-bus')?.message).toBe(thrown)
  })

  it('collects the same message definePreset throws, for an override naming an unknown pipeline', () => {
    const testOptions = options({
      modules: baseModules,
      features: [],
      overrides: { doesNotExist: ['authn.requireUser'] },
    })
    let thrown: string | undefined
    try {
      definePreset(testOptions)
    } catch (err) {
      thrown = err instanceof Error ? err.message : String(err)
    }
    const { preset, problems } = checkPreset(testOptions)
    expect(problems[0]?.code).toBe('preset/override-unknown-pipeline')
    expect(problems[0]?.message).toBe(thrown)
    expect(preset.pipelines.some((p) => p.name === 'doesNotExist')).toBe(false)
  })

  it('never throws, unlike definePreset, and still composes a preset', () => {
    const testOptions = options({ modules: baseModules, features: [], exclude: ['doesNotExist'] })
    expect(() => checkPreset(testOptions)).not.toThrow()
    const { preset, problems } = checkPreset(testOptions)
    expect(problems[0]?.code).toBe('preset/exclude-unknown-pipeline')
    expect(preset.pipelines.length).toBeGreaterThan(0)
  })

  it('applies a valid override exactly as given even when a different, unrelated problem exists', () => {
    const testOptions = options({
      modules: baseModules.filter((m) => m.use !== eventsBus),
      features: [],
      overrides: { me: ['authn.requireUser', 'authn.loadIdentity', 'events.emit:me.viewed'] },
    })
    const { preset, problems } = checkPreset(testOptions)
    expect(problems.some((p) => p.code === 'preset/missing-event-bus')).toBe(true)
    expect(preset.pipelines.find((p) => p.name === 'me')?.steps).toEqual([
      'authn.requireUser',
      'authn.loadIdentity',
      'events.emit:me.viewed',
    ])
  })

  it('collects every independent problem in one call instead of stopping at the first', () => {
    const testOptions = options({
      modules: baseModules.filter((m) => m.use !== eventsBus),
      features: [],
      collections: { 'Bad-Name': { kind: 'single', fields: {} } },
      overrides: { login: ['authn.login'], doesNotExist: ['authn.requireUser'] },
      exclude: ['login', 'alsoMissing'],
    })
    const { problems } = checkPreset(testOptions)
    const codes = problems.map((p) => p.code)
    expect(codes).toContain('preset/collection-name-invalid')
    expect(codes).toContain('preset/missing-event-bus')
    expect(codes).toContain('preset/override-unknown-pipeline')
    expect(codes).toContain('preset/exclude-unknown-pipeline')
    expect(codes).toContain('preset/override-and-exclude')
    expect(problems.length).toBeGreaterThanOrEqual(5)
  })

  it('drops the atomic group around a content write and is still reported, with the override applied as given', () => {
    const testOptions = options({
      modules: baseModules,
      features: [],
      overrides: {
        deletePage: ['authn.requireUser', 'authz.requireRole', 'authz.require:pages.manage', 'content.remove:pages'],
      },
    })
    const { preset, problems } = checkPreset(testOptions)
    expect(problems.some((p) => p.code === 'preset/override-drops-atomic-group' && p.pipeline === 'deletePage')).toBe(
      true,
    )
    expect(problems.filter((p) => p.code === 'preset/override-drops-guard').map((p) => p.pipeline)).toEqual([
      'deletePage',
    ])
    expect(preset.pipelines.find((p) => p.name === 'deletePage')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      'content.remove:pages',
    ])
  })

  it.each([
    ['updateUser', ['authn.requireUser', 'authz.require:users.manage', 'authn.updateUser', 'events.emit:user.updated']],
    [
      'deactivateUser',
      ['authn.requireUser', 'authz.require:users.manage', 'authn.deactivateUser', 'events.emit:user.deactivated'],
    ],
    [
      'deleteUser',
      ['authn.requireUser', 'authz.require:users.manage', 'authn.deleteUser', 'events.emit:user.deleted?with=result'],
    ],
  ])(
    'reports an override of %s that runs the user change outside an atomic group, without the events queue',
    (pipeline, steps) => {
      const { problems } = checkPreset(
        options({ modules: baseModules, features: [], overrides: { [pipeline]: steps } }),
      )
      expect(problems.filter((p) => p.code === 'preset/override-drops-atomic-group').map((p) => p.pipeline)).toEqual([
        pipeline,
      ])
    },
  )

  it('accepts an override of deactivateUser that keeps the user change in an atomic group', () => {
    const steps = [
      'authn.requireUser',
      'authz.require:users.manage',
      'authn.requireRecentAuth:300',
      { atomic: ['authn.deactivateUser'] },
      'events.emit:user.deactivated',
      'events.relay',
    ]
    const { problems } = checkPreset(
      options({ modules: baseModules, features: [], overrides: { deactivateUser: steps } }),
    )
    expect(problems.filter((p) => p.code === 'preset/override-drops-atomic-group')).toEqual([])
  })
})

describe('checkPreset: dependent re-rendering and queue lanes', () => {
  const queue = '@michaelthielemann/kestrel-events-queue'
  const deliveryStatic = '@michaelthielemann/kestrel-delivery-static'
  const collections = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
    profile: { kind: 'single', fields: { bio: {} } },
  }

  function modules(
    features: readonly string[],
    { render, lanes, delayMs }: { render?: string; lanes?: unknown; delayMs?: unknown } = {},
  ): { use: string; config?: unknown }[] {
    const queued = features.includes('eventsQueue')
    const list: { use: string; config?: unknown }[] = baseModules.filter(
      (m) => !(queued && m.use === '@michaelthielemann/kestrel-events-direct'),
    )
    const queueConfig = { ...(lanes === undefined ? {} : { lanes }), ...(delayMs === undefined ? {} : { delayMs }) }
    if (queued) list.push(Object.keys(queueConfig).length === 0 ? { use: queue } : { use: queue, config: queueConfig })
    if (features.includes('delivery')) {
      list.push({ use: '@michaelthielemann/kestrel-renderer-nuxt' })
      list.push({ use: deliveryStatic, config: render === undefined ? {} : { dependencies: { render } } })
    }
    if (features.includes('images')) list.push({ use: '@michaelthielemann/kestrel-images-default' })
    return list
  }

  function thrownBy(testOptions: PresetOptions): string | undefined {
    try {
      definePreset(testOptions)
    } catch (err) {
      return err instanceof Error ? err.message : String(err)
    }
    return undefined
  }

  function expectParity(testOptions: PresetOptions, code: string, pipeline?: string): void {
    const thrown = thrownBy(testOptions)
    expect(thrown, code).toBeDefined()
    const { problems } = checkPreset(testOptions)
    const problem = problems.find((p) => p.code === code)
    expect(problem?.message).toBe(thrown)
    if (pipeline !== undefined) expect(problem?.pipeline).toBe(pipeline)
  }

  it('collects a queue with delivery whose delivery-static renders in the background', () => {
    const features = ['eventsQueue', 'delivery']
    expectParity(
      options({
        modules: modules(features, {
          render: 'background',
          lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] },
        }),
        features,
        collections,
      }),
      'preset/render-mode-needs-events',
    )
  })

  it('collects render mode "events" without the queue', () => {
    expectParity(
      options({ modules: modules(['delivery'], { render: 'events' }), features: ['delivery'], collections }),
      'preset/render-mode-needs-queue',
    )
  })

  it('collects a queue entry without lanes, and lanes that split the page renders from the llms.txt export', () => {
    const features = ['eventsQueue', 'delivery']
    expectParity(
      options({ modules: modules(features, { render: 'events' }), features, collections }),
      'preset/page-renders-lane',
    )
    expectParity(
      options({
        modules: modules(features, { render: 'events', lanes: { pages: ['republishOutput'], llms: ['refreshLlms'] } }),
        features,
        collections,
      }),
      'preset/page-renders-lane',
    )
  })

  it('collects a queue whose lanes leave the index export in the main lane or share its lane, naming it', () => {
    const features = ['eventsQueue', 'delivery']
    expectParity(
      options({
        modules: modules(features, { render: 'events', lanes: { pages: ['republishOutput', 'refreshLlms'] } }),
        features,
        collections,
      }),
      'preset/index-exports-lane',
      'refreshIndexes',
    )
    expectParity(
      options({
        modules: modules(features, {
          render: 'events',
          lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes', 'purgeEvents'] },
        }),
        features,
        collections,
      }),
      'preset/index-exports-lane',
      'refreshIndexes',
    )
  })

  it('derives a lane of its own for publishPage and drops it from the relay only with publishInLane', () => {
    const features = ['eventsQueue', 'delivery'] as const
    expect(relayPipelinesFor(features)).toEqual(['publishPage', 'unpublishPage'])
    expect(lanesFor(features)).toEqual({ pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] })
    expect(relayPipelinesFor(features, { publishInLane: true })).toEqual(['unpublishPage'])
    expect(lanesFor(features, { publishInLane: true })).toEqual({
      pages: ['republishOutput', 'refreshLlms'],
      indexes: ['refreshIndexes'],
      publish: ['publishPage'],
    })
    expect(relayPipelinesFor(['delivery'], { publishInLane: true })).toEqual(['publishPage', 'unpublishPage'])
    expect(lanesFor(['delivery'], { publishInLane: true })).toEqual({})
  })

  it('composes the preset with publishPage in its own lane, apart from the page re-renders', () => {
    const features = ['eventsQueue', 'delivery']
    const lanes = { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'], publish: ['publishPage'] }
    expect(
      thrownBy(
        options({
          modules: modules(features, { render: 'events', lanes, delayMs: delaysFor(['eventsQueue', 'delivery']) }),
          features,
          collections,
        }),
      ),
    ).toBeUndefined()
    const shared = { pages: ['republishOutput', 'refreshLlms', 'publishPage'], indexes: ['refreshIndexes'] }
    expectParity(
      options({
        modules: modules(features, {
          render: 'events',
          lanes: shared,
          delayMs: delaysFor(['eventsQueue', 'delivery']),
        }),
        features,
        collections,
      }),
      'preset/page-renders-lane',
    )
  })

  it('collects a delayMs entry naming a preset pipeline this configuration does not compose, naming it', () => {
    const features = ['eventsQueue']
    expectParity(
      options({ modules: modules(features, { delayMs: { refreshLlms: 3000 } }), features, collections }),
      'preset/delay-pipeline-unknown',
      'refreshLlms',
    )
  })

  it('collects a delayMs that leaves out or changes the delay of an index export the preset composes, naming it', () => {
    const features = ['eventsQueue', 'delivery']
    const lanes = { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] }
    expectParity(
      options({ modules: modules(features, { render: 'events', lanes, delayMs: {} }), features, collections }),
      'preset/index-export-delays',
      'refreshIndexes',
    )
    expectParity(
      options({
        modules: modules(features, { render: 'events', lanes, delayMs: { refreshIndexes: 60_000, refreshLlms: 3000 } }),
        features,
        collections,
      }),
      'preset/index-export-delays',
      'refreshIndexes',
    )
    expectParity(
      options({
        modules: modules(features, { render: 'events', lanes, delayMs: { refreshIndexes: 1000, refreshLlms: 0 } }),
        features,
        collections,
      }),
      'preset/index-export-delays',
      'refreshLlms',
    )
    expect(
      thrownBy(
        options({
          modules: modules(features, { render: 'events', lanes, delayMs: { refreshIndexes: 60_000 } }),
          features,
          collections,
        }),
      ),
    ).toBe(
      'preset: module "@michaelthielemann/kestrel-events-queue" holds back pipeline "refreshIndexes" for 60000 ms and leaves out pipeline "refreshLlms" in delayMs, but the preset fixes "refreshIndexes" at 1000 ms and "refreshLlms" at 3000 ms – spread delaysFor(features) into delayMs and add your own pipelines after it: { ...delaysFor(features), myPipeline: 5000 }',
    )
    expect(
      checkPreset(
        options({
          modules: modules(features, { render: 'events', lanes, delayMs: { refreshIndexes: 1000, refreshLlms: 3000 } }),
          features,
          collections,
        }),
      ).problems,
    ).toEqual([])
  })

  it("names every index export a delayMs of the site's own pipelines leaves out, and accepts those pipelines next to delaysFor(features)", () => {
    const features = ['eventsQueue', 'delivery']
    const lanes = { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] }
    expect(
      thrownBy(
        options({
          modules: modules(features, { render: 'events', lanes, delayMs: { digest: 60_000 } }),
          features,
          collections,
        }),
      ),
    ).toBe(
      'preset: module "@michaelthielemann/kestrel-events-queue" leaves out pipelines "refreshIndexes" and "refreshLlms" in delayMs, but the preset fixes "refreshIndexes" at 1000 ms and "refreshLlms" at 3000 ms – spread delaysFor(features) into delayMs and add your own pipelines after it: { ...delaysFor(features), myPipeline: 5000 }',
    )
    expect(
      checkPreset(
        options({
          modules: modules(features, {
            render: 'events',
            lanes,
            delayMs: { ...delaysFor(['eventsQueue', 'delivery']), digest: 60_000 },
          }),
          features,
          collections,
        }),
      ).problems,
    ).toEqual([])
  })

  it("collects a background delivery-static whose indexesDelayMs differs from the preset's", () => {
    const features = ['delivery']
    const list = modules(features).map((entry) =>
      entry.use === deliveryStatic
        ? { use: deliveryStatic, config: { dependencies: { render: 'background', indexesDelayMs: 0 } } }
        : entry,
    )
    expectParity(options({ modules: list, features, collections }), 'preset/index-export-delays')
    expect(thrownBy(options({ modules: list, features, collections }))).toBe(
      'preset: module "@michaelthielemann/kestrel-delivery-static" holds back the index export for 0 ms in dependencies.indexesDelayMs, but the preset fixes that delay at 1000 ms – leave indexesDelayMs out, or set it to 1000',
    )
    const fixed = modules(features).map((entry) =>
      entry.use === deliveryStatic
        ? { use: deliveryStatic, config: { dependencies: { render: 'background', indexesDelayMs: 1000 } } }
        : entry,
    )
    expect(checkPreset(options({ modules: fixed, features, collections })).problems).toEqual([])
  })

  it('collects a lane naming a preset pipeline this configuration does not compose, naming it', () => {
    const features = ['eventsQueue']
    expectParity(
      options({ modules: modules(features, { lanes: { pages: ['republishOutput'] } }), features, collections }),
      'preset/lane-pipeline-unknown',
      'republishOutput',
    )
    expectParity(
      options({ modules: modules(features, { lanes: { pages: ['inboxPageMissed'] } }), features, collections }),
      'preset/lane-pipeline-unknown',
      'inboxPageMissed',
    )
  })

  it('names session.idleTimeoutSeconds when an override, an exclude or a lane names sessionTimes without an idle limit', () => {
    const hint =
      'has no "idleTimeoutSeconds", so the preset does not compose it – pass session: { idleTimeoutSeconds } to presetModuleConfig()'
    const features = ['eventsQueue']
    const override = options({
      modules: modules(features),
      features,
      collections,
      overrides: { sessionTimes: ['authn.requireUser', 'authn.loadSession'] },
    })
    expectParity(override, 'preset/override-unknown-pipeline', 'sessionTimes')
    expect(thrownBy(override)).toContain(hint)
    const exclude = options({ modules: modules(features), features, collections, exclude: ['sessionTimes'] })
    expectParity(exclude, 'preset/exclude-unknown-pipeline', 'sessionTimes')
    expect(thrownBy(exclude)).toContain(hint)
    const lane = options({ modules: modules(features, { lanes: { pages: ['sessionTimes'] } }), features, collections })
    expectParity(lane, 'preset/lane-pipeline-unknown', 'sessionTimes')
    expect(thrownBy(lane)).toContain(hint)
    expect(
      thrownBy(options({ modules: modules(features), features, collections, exclude: ['doesNotExist'] })),
    ).not.toContain('idleTimeoutSeconds')
  })

  it('collects an override that drops an emit a dependents pipeline listens to, naming the pipeline, and still applies it', () => {
    const override = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:profile.write',
      { atomic: ['content.set:profile?expectedUpdatedAt=required'] },
      'events.relay',
    ]
    const testOptions = options({
      modules: modules(['delivery']),
      features: ['delivery'],
      collections,
      overrides: { setProfile: override },
    })
    expectParity(testOptions, 'preset/override-drops-watched-emit', 'setProfile')
    expect(checkPreset(testOptions).preset.pipelines.find((p) => p.name === 'setProfile')?.steps).toEqual(override)
  })

  it("collects an override that places events.relay before the entry carrying the pipeline's own events.emit: step", () => {
    const override = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      'events.relay',
      { atomic: ['content.remove:pages', 'events.emit:page.deleted'] },
    ]
    const testOptions = options({
      modules: modules([]),
      features: [],
      collections,
      overrides: { deletePage: override },
    })
    expectParity(testOptions, 'preset/override-relay-before-emit', 'deletePage')
    expect(checkPreset(testOptions).preset.pipelines.find((p) => p.name === 'deletePage')?.steps).toEqual(override)
  })

  it("accepts an eventsQueue override that keeps events.emit outside the group but relay correctly after it: the upgrade tool's own rule offers moving it in, checkPreset does not block it", () => {
    const features = ['eventsQueue']
    const override = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      { atomic: ['content.remove:pages'] },
      'events.emit:page.deleted',
      'events.relay',
    ]
    const testOptions = options({
      modules: modules(features),
      features,
      collections,
      overrides: { deletePage: override },
      dropGuards: { deletePage: { 'authz.require:pages.delete': 'authz.require:pages.manage' } },
      unlimitedLogin: true,
    })
    expect(checkPreset(testOptions).problems).toEqual([])
    expect(checkPreset(testOptions).warnings).toEqual([])
  })

  it('collects a queue entry without lanes when images renders variants, since they would run in the main lane', () => {
    const features = ['eventsQueue', 'images']
    expectParity(
      options({ modules: modules(features), features }),
      'preset/generate-image-variants-lane',
      'generateImageVariants',
    )
    expect(
      checkPreset(options({ modules: modules(features, { lanes: { variants: ['generateImageVariants'] } }), features }))
        .problems,
    ).toEqual([])
  })

  it('collects every one of these problems in one call', () => {
    const features = ['eventsQueue', 'delivery', 'images']
    const { problems } = checkPreset(
      options({
        modules: modules(features, { render: 'background' }),
        features,
        collections,
        overrides: {
          setProfile: [
            'authn.requireUser',
            { atomic: ['content.complete:profile', 'content.set:profile?expectedUpdatedAt=required'] },
            'events.relay',
          ],
        },
      }),
    )
    expect(problems.map((p) => p.code).sort()).toEqual([
      'preset/generate-image-variants-lane',
      'preset/index-exports-lane',
      'preset/override-drops-guard',
      'preset/override-drops-watched-emit',
      'preset/page-renders-lane',
      'preset/render-mode-needs-events',
    ])
    expect(problems.filter((p) => p.code === 'preset/override-drops-guard').map((p) => p.message)).toEqual([
      'preset: override for "setProfile" drops guard step "authz.require:profile.write" – the preset checks the caller or the input there; keep it, or name the step that replaces it in dropGuards: { setProfile: { "authz.require:profile.write": "<step>" } }',
    ])
  })
})

describe('private blob prefixes', () => {
  const replication = (config: Record<string, unknown>) => ({
    use: '@michaelthielemann/kestrel-replication-sqlite',
    config: { file: 'data/kestrel.db', siteId: 'test-site', ...config },
  })

  function problemCodes(modules: readonly { use: string; config?: unknown }[]): string[] {
    return checkPreset({ modules: [...baseModules, ...modules], features: [] }).problems.map((problem) => problem.code)
  }

  it("follows the prefix replication-sqlite's own schema defaults to, so a changed backend default is checked against the public tree", () => {
    const defaultPrefix = replicationSqliteConfig.parse({ file: 'data/kestrel.db', siteId: 'test-site' }).prefix
    const deliveryUnderDefault = {
      use: '@michaelthielemann/kestrel-delivery-static',
      config: { prefix: defaultPrefix },
    }
    expect(problemCodes([deliveryUnderDefault, replication({})])).toContain('preset/private-prefix-public')
    expect(problemCodes([deliveryUnderDefault, replication({ prefix: 'other/replica/' })])).not.toContain(
      'preset/private-prefix-public',
    )
  })

  it('accepts the replica under its own default prefix next to the public site/ tree', () => {
    expect(problemCodes([replication({})])).not.toContain('preset/private-prefix-public')
    expect(problemCodes([replication({ prefix: 'private/replica/' })])).not.toContain('preset/private-prefix-public')
  })

  it('refuses a replica prefix under the public site/ tree, naming both prefixes', () => {
    const testOptions: PresetOptions = {
      modules: [...baseModules, replication({ prefix: 'site/replica/' })],
      features: [],
    }
    expect(() => definePreset(testOptions)).toThrow(/replication-sqlite.*"site\/replica\/".*public.*"site\/"/)
    expect(problemCodes([replication({ prefix: 'site/replica/' })])).toContain('preset/private-prefix-public')
  })

  it('refuses a replica prefix that contains the public tree, such as the whole store', () => {
    expect(problemCodes([replication({ prefix: '' })])).toContain('preset/private-prefix-public')
  })

  it('refuses a replica under a public prefix configured on delivery-static or media-default', () => {
    expect(
      problemCodes([
        { use: '@michaelthielemann/kestrel-delivery-static', config: { prefix: 'www/' } },
        replication({ prefix: 'www/replica/' }),
      ]),
    ).toContain('preset/private-prefix-public')
    const mediaModules = baseModules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-media-default'
        ? { use: entry.use, config: { publicCopy: { prefix: 'pub/' } } }
        : entry,
    )
    const { problems } = checkPreset({ modules: [...mediaModules, replication({ prefix: 'pub/db/' })], features: [] })
    expect(problems.map((problem) => problem.code)).toContain('preset/private-prefix-public')
  })

  it('refuses a database backup key under the public tree', () => {
    expect(
      problemCodes([
        {
          use: '@michaelthielemann/kestrel-backup-blobstore',
          config: { file: 'data/kestrel.db', key: 'site/backup/kestrel.db' },
        },
      ]),
    ).toContain('preset/private-prefix-public')
    expect(
      problemCodes([
        {
          use: '@michaelthielemann/kestrel-backup-blobstore',
          config: { file: 'data/kestrel.db', key: 'backup/kestrel.db' },
        },
      ]),
    ).not.toContain('preset/private-prefix-public')
  })
})

describe('references-default schemas on a hand-written module list', () => {
  const collections = {
    settings: { kind: 'single' as const, fields: { title: { type: 'text' }, navigation: { type: 'json' } } },
    pages: {
      kind: 'multi' as const,
      fields: {
        slug: { type: 'slug' },
        title: { type: 'text' },
        status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        body: { type: 'json' },
        cover: { type: 'ref', to: 'media' },
      },
    },
  }
  const validated = {
    'settings.navigation': '/srv/app/schemas/settings.navigation.json',
    'pages.body': '/srv/app/.nuxt/kestrel/pages.body.json',
  }
  const targets = { pages: { content: 'pages' }, media: { media: true } }

  function withReferences(config: Record<string, unknown>): PresetOptions {
    return {
      modules: [
        ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
        { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: validated } },
        {
          use: '@michaelthielemann/kestrel-references-default',
          config: { reportVerb: 'manage', accept: { 'pages.cover': ['image/*'] }, ...config },
        },
      ],
      features: ['references'],
      collections,
      unlimitedLogin: true,
    }
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function warningCodes(testOptions: PresetOptions): string[] {
    return checkPreset(testOptions).warnings.map((warning) => warning.code)
  }

  function warnedBy(testOptions: PresetOptions): string[] {
    clearHostWarnings()
    definePreset(testOptions)
    return collectedHostWarnings().map((warning) => warning.message)
  }

  it('warns about an entry with targets only, naming the missing schema and the fix, and still composes', () => {
    clearHostWarnings()
    const preset = definePreset(withReferences({ targets }))
    const full = definePreset(withReferences({ targets, schemas: validated }))
    expect(preset.pipelines.map((pipeline) => pipeline.name)).toEqual(full.pipelines.map((pipeline) => pipeline.name))
    expect(collectedHostWarnings()).toHaveLength(1)
    const { message = '', hint = '' } = collectedHostWarnings()[0] ?? {}
    expect(message).toContain(
      'preset: feature "references" needs schema "pages.body" in references-default config, as validate-jsonschema has them',
    )
    expect(hint).toMatch(
      /set schemas: referenceSchemas\(\{ features, collections, collectionsUi, fieldTypes \}\) on the entry/,
    )
    const { problems, warnings } = checkPreset(withReferences({ targets }))
    expect(problems.map((problem) => problem.code)).not.toContain('preset/references-needs-schemas')
    expect(warnings).toEqual([{ code: 'preset/references-needs-schemas', message, hint }])
  })

  it('reports a replication-sqlite entry without siteId as a problem, and not with one', () => {
    const replicating = (config: Record<string, unknown>): PresetOptions => {
      const options = withReferences({ targets, schemas: validated })
      return {
        ...options,
        modules: [
          ...options.modules,
          { use: '@michaelthielemann/kestrel-replication-sqlite', config: { file: 'kestrel.db', ...config } },
        ],
        features: ['references', 'replication'],
      }
    }
    const unnamed = checkPreset(replicating({})).problems.filter(
      (problem) => problem.code === 'preset/replica-site-id-unset',
    )
    expect(unnamed.map((problem) => problem.message)).toEqual([
      expect.stringContaining('module "@michaelthielemann/kestrel-replication-sqlite" has no siteId'),
    ])
    expect(checkPreset(replicating({ siteId: '' })).problems.map((problem) => problem.code)).toContain(
      'preset/replica-site-id-unset',
    )
    expect(checkPreset(replicating({ siteId: 'production' })).problems.map((problem) => problem.code)).not.toContain(
      'preset/replica-site-id-unset',
    )
    expect(warningCodes(replicating({}))).not.toContain('preset/replica-site-id-unset')
  })

  it('stops definePreset for a replication-sqlite entry without siteId, and not with one', () => {
    const replicating = (config: Record<string, unknown>): PresetOptions => {
      const options = withReferences({ targets, schemas: validated })
      return {
        ...options,
        modules: [
          ...options.modules,
          { use: '@michaelthielemann/kestrel-replication-sqlite', config: { file: 'kestrel.db', ...config } },
        ],
        features: ['references', 'replication'],
      }
    }
    expect(() => definePreset(replicating({}))).toThrow(/has no siteId/)
    expect(() => definePreset(replicating({ siteId: '' }))).toThrow(/has no siteId/)
    expect(() => definePreset(replicating({ siteId: 'production' }))).not.toThrow()
  })

  it('warns about a links-default or references-default entry without reportVerb, and not with one', () => {
    const withoutVerb = withReferences({ targets, schemas: validated })
    const entries = withoutVerb.modules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-references-default'
        ? { use: entry.use, config: { targets, schemas: validated } }
        : entry,
    )
    const warnings = checkPreset({
      ...withoutVerb,
      modules: [...entries, { use: '@michaelthielemann/kestrel-links-default', config: {} }],
      features: ['references', 'links'],
    }).warnings
    expect(
      warnings.filter((warning) => warning.code === 'preset/report-verb-unset').map((warning) => warning.message),
    ).toEqual([
      expect.stringContaining('module "@michaelthielemann/kestrel-links-default" has no reportVerb'),
      expect.stringContaining('module "@michaelthielemann/kestrel-references-default" has no reportVerb'),
    ])
    expect(warningCodes(withReferences({ targets, schemas: validated }))).not.toContain('preset/report-verb-unset')
  })

  it('accepts an entry with the body schema alone while the validator carries more json field schemas without x-kestrel-ref', () => {
    const more = {
      ...validated,
      'settings.footerLink': {
        anyOf: [{ type: 'object', properties: { type: { type: 'string' }, id: { type: 'string' } } }, { type: 'null' }],
      },
      'redirects.rules': '/srv/app/schemas/redirects.rules.json',
    }
    const options = withReferences({ targets, schemas: { 'pages.body': validated['pages.body'] } })
    const extra = {
      ...options,
      collections: {
        ...collections,
        settings: { kind: 'single' as const, fields: { ...collections.settings.fields, footerLink: { type: 'json' } } },
      },
      modules: options.modules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: more } }
          : entry,
      ),
    }
    expect(warningCodes(extra)).not.toContain('preset/references-needs-schemas')
  })

  it('asks for an inline json field schema that carries x-kestrel-ref', () => {
    const options = withReferences({ targets, schemas: { 'pages.body': validated['pages.body'] } })
    const marked = {
      ...validated,
      'settings.navigation': {
        type: 'array',
        items: { type: 'object', properties: { icon: { type: 'string', 'x-kestrel-ref': 'media' } } },
      },
    }
    const extra = {
      ...options,
      modules: options.modules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: marked } }
          : entry,
      ),
    }
    expect(warnedBy(extra)).toEqual([
      expect.stringContaining('needs schema "settings.navigation" in references-default config'),
    ])
  })

  it('still asks for the body schema when the model uses a field type definePreset() is not given', () => {
    const options = withReferences({ targets })
    const custom = {
      ...options,
      collections: {
        ...collections,
        pages: { ...collections.pages, fields: { ...collections.pages.fields, rating: { type: 'stars' } } },
      },
    }
    expect(warnedBy(custom)).toEqual([
      expect.stringContaining('needs schema "pages.body" in references-default config'),
    ])
  })

  it('accepts the entry once it carries the json field schemas from referenceSchemas()', () => {
    const schemas = referenceSchemas({ features: ['references'], collections, schemas: validated })
    expect(schemas).toEqual(validated)
    expect(warningCodes(withReferences({ targets, schemas }))).not.toContain('preset/references-needs-schemas')
  })

  it('asks for no schema of a field that is not stored as json, nor without the references feature', () => {
    const options = withReferences({ targets, schemas: validated })
    const extra = {
      ...options,
      modules: options.modules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: { ...validated, 'pages.slug': { type: 'string' } } } }
          : entry,
      ),
    }
    expect(warningCodes(extra)).not.toContain('preset/references-needs-schemas')
    const off = { ...withReferences({ targets }), features: [] }
    expect(warningCodes(off)).not.toContain('preset/references-needs-schemas')
  })
})

describe('guard steps an override drops', () => {
  const mfaModule = { use: '@michaelthielemann/kestrel-mfa-totp' }
  const limited = { modules: baseModules, features: [] }
  const updateUserWithoutPermission = [
    'authn.requireUser',
    'authz.requireRole',
    'authn.requireRecentAuth:300',
    'authz.validateRoles:roles',
    { atomic: ['authn.updateUser'] },
    'events.emit:user.updated',
    'events.relay',
  ]

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function guardProblems(testOptions: PresetOptions): { pipeline?: string; message: string }[] {
    return checkPreset(testOptions)
      .problems.filter((problem) => problem.code === 'preset/override-drops-guard')
      .map(({ pipeline, message }) => (pipeline === undefined ? { message } : { pipeline, message }))
  }

  it('reports an override of updateUser without its permission check as a problem, naming pipeline and step, and still composes it as given', () => {
    const testOptions = options({ ...limited, overrides: { updateUser: updateUserWithoutPermission } })
    const { preset, problems, warnings } = checkPreset(testOptions)
    expect(problems.map((problem) => problem.code)).toEqual(['preset/override-drops-guard'])
    expect(warnings).toEqual([])
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'updateUser',
        message:
          'preset: override for "updateUser" drops guard step "authz.require:users.manage" – the preset checks the caller or the input there; keep it, or name the step that replaces it in dropGuards: { updateUser: { "authz.require:users.manage": "<step>" } }',
      },
    ])
    expect(preset.pipelines.find((p) => p.name === 'updateUser')?.steps).toEqual(updateUserWithoutPermission)
  })

  it('stops definePreset with the same message', () => {
    const testOptions = options({ ...limited, overrides: { updateUser: updateUserWithoutPermission } })
    expect(() => definePreset(testOptions)).toThrow(guardProblems(testOptions)[0]?.message ?? 'no problem')
  })

  it('reports once per dropped guard step, for the session, the permission and the input validation alike', () => {
    const testOptions = options({
      ...limited,
      overrides: {
        updatePage: [
          'authz.requireRole',
          { atomic: ['content.update:pages?expectedUpdatedAt=required'] },
          'events.emit:page.updated',
          'events.relay',
        ],
      },
    })
    expect(
      guardProblems(testOptions).map((problem) => problem.message.match(/drops guard step "([^"]+)"/)?.[1]),
    ).toEqual([
      'authn.requireUser',
      'authz.require:pages.write',
      'validate.check:pages.body',
      'validate.sanitize:pages.body',
    ])
  })

  it('accepts a dropped guard step that dropGuards replaces with a step the override runs', () => {
    const steps = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      { atomic: ['content.remove:pages', 'site.indexPath:pages'] },
      'site.announcePaths',
      'events.emit:page.deleted',
      'events.relay',
    ]
    const testOptions = options({
      ...limited,
      overrides: { deletePage: steps },
      dropGuards: { deletePage: { 'authz.require:pages.delete': 'authz.require:pages.manage' } },
    })
    expect(guardProblems(testOptions)).toEqual([])
    expect(checkPreset(testOptions).problems).toEqual([])
    expect(
      guardProblems(options({ ...limited, overrides: { deletePage: steps } })).map((problem) => problem.pipeline),
    ).toEqual(['deletePage'])
  })

  it('keeps reporting when the replacement dropGuards names is missing from the override', () => {
    const testOptions = options({
      ...limited,
      overrides: { updateUser: updateUserWithoutPermission },
      dropGuards: { updateUser: { 'authz.require:users.manage': 'authz.require:users.admin' } },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'updateUser',
        message:
          'preset: override for "updateUser" drops guard step "authz.require:users.manage" – dropGuards replaces it with "authz.require:users.admin", which the override does not run; add that step to the override',
      },
    ])
  })

  it('keeps reporting when the replacement dropGuards names checks neither the caller nor the input', () => {
    const testOptions = options({
      ...limited,
      overrides: { updateUser: updateUserWithoutPermission },
      dropGuards: { updateUser: { 'authz.require:users.manage': 'authn.updateUser' } },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'updateUser',
        message:
          'preset: override for "updateUser" drops guard step "authz.require:users.manage" – dropGuards replaces it with "authn.updateUser", which checks neither the caller nor the input; name a guard step the override runs in its place',
      },
    ])
  })

  it('keeps reporting when a dropped sanitize step is replaced by a step that sanitizes nothing', () => {
    const collections = {
      pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
      talks: { kind: 'multi', fields: { title: {}, description: { type: 'richtext' } } },
    }
    const steps = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:talks.write',
      'validate.check:talks.description',
      { atomic: ['content.update:talks?expectedUpdatedAt=required'] },
      'events.emit:talks.updated',
      'events.relay',
    ]
    const testOptions = options({
      ...limited,
      collections,
      overrides: { updateTalks: steps },
      dropGuards: { updateTalks: { 'validate.sanitizeHtml:description': 'validate.check:talks.description' } },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'updateTalks',
        message:
          'preset: override for "updateTalks" drops guard step "validate.sanitizeHtml:description" – dropGuards replaces it with "validate.check:talks.description", which sanitizes nothing; name a sanitize step the override runs in its place',
      },
    ])
    const sanitized = [...steps.slice(0, 3), 'validate.sanitizeHtml:summary', ...steps.slice(3)]
    expect(
      guardProblems(
        options({
          ...limited,
          collections,
          overrides: { updateTalks: sanitized },
          dropGuards: { updateTalks: { 'validate.sanitizeHtml:description': 'validate.sanitizeHtml:summary' } },
        }),
      ),
    ).toEqual([])
  })

  it('reports a dropGuards entry that has no effect: a pipeline without an override, or a step the override keeps', () => {
    const testOptions = options({
      ...limited,
      overrides: { updateUser: [...updateUserWithoutPermission, 'authz.require:users.manage'] },
      dropGuards: {
        listUsers: { 'authz.require:users.manage': 'authz.require:users.admin' },
        updateUser: { 'authz.require:users.manage': 'authz.require:users.admin' },
      },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'listUsers',
        message: 'preset: dropGuards names pipeline "listUsers", which no override replaces – remove the entry',
      },
      {
        pipeline: 'updateUser',
        message:
          'preset: dropGuards for "updateUser" names "authz.require:users.manage", which the override does not drop – remove the entry',
      },
    ])
    expect(checkPreset(testOptions).warnings).toEqual([])
  })

  it('does not let dropGuards excuse a dropped mfa.check or ratelimit.check: step, and names unlimitedLogin for a sign-in pipeline', () => {
    const features = ['mfa']
    const login = ['authn.login', 'ratelimit.rememberDevice:loginAccount', 'events.emit:auth.loggedIn', 'events.relay']
    const testOptions = options({
      modules: [...baseModules, mfaModule],
      features,
      overrides: { login: [...login, 'authz.require:auth.login'] },
      dropGuards: {
        login: {
          'mfa.check': 'authz.require:auth.login',
          'ratelimit.check:login': 'authz.require:auth.login',
          'ratelimit.check:loginAccount': 'authz.require:auth.login',
        },
      },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'login',
        message:
          'preset: override for "login" drops guard step "ratelimit.check:login" – the preset checks the caller or the input there; keep it, or set unlimitedLogin: true when something in front of the server limits sign-ins, which dropGuards cannot replace',
      },
      {
        pipeline: 'login',
        message:
          'preset: override for "login" drops guard step "ratelimit.check:loginAccount" – the preset checks the caller or the input there; keep it, or set unlimitedLogin: true when something in front of the server limits sign-ins, which dropGuards cannot replace',
      },
      {
        pipeline: 'login',
        message:
          'preset: override for "login" drops guard step "mfa.check" – the preset checks the caller or the input there; keep it, or turn the "mfa" feature off, which dropGuards cannot replace',
      },
    ])
  })

  it('names no way around a dropped password-check limit', () => {
    const testOptions = options({
      ...limited,
      overrides: {
        changePassword: [
          'authn.requireUser',
          'authn.changePassword',
          'events.emit:user.passwordChanged',
          'events.relay',
        ],
      },
    })
    expect(guardProblems(testOptions)).toEqual([
      {
        pipeline: 'changePassword',
        message:
          'preset: override for "changePassword" drops guard step "ratelimit.check:passwordCheck" – the preset checks the caller or the input there; keep it; every preset limits password checks, which dropGuards cannot replace',
      },
    ])
  })

  it('says nothing about an override that keeps every guard step, an excluded pipeline, or steps that are no guard', () => {
    const steps = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authn.requireRecentAuth:300',
      'authz.validateRoles:roles',
      { atomic: ['authn.updateUser'] },
      'events.emit:user.updated',
      'events.relay',
      'events.emit:user.audited',
    ]
    expect(guardProblems(options({ ...limited, overrides: { updateUser: steps } }))).toEqual([])
    expect(
      guardProblems(
        options({
          ...limited,
          overrides: { listUsers: ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage'] },
        }),
      ),
    ).toEqual([])
  })
})

describe('an override that narrows only the public read of a single collection', () => {
  const collections = {
    ...DEFAULT_COLLECTIONS,
    settings: { kind: 'single', fields: { title: {}, note: {} } },
    profile: { kind: 'single', fields: { bio: {}, note: {} } },
  }
  const narrowed = [
    'authn.identifyUser',
    'authz.require:profile.read',
    'content.get:profile',
    'project.withoutNote',
    'authz.fields:profile?shape=item',
  ]
  const found = (overrides: Record<string, unknown>) =>
    checkPreset(
      options({ modules: baseModules, features: [], collections, unlimitedLogin: true, overrides }),
    ).warnings.filter(({ code }) => code === 'preset/editor-read-not-overridden')

  it('is named, since the editor and an export read the other one', () => {
    expect(found({ getProfile: narrowed })).toEqual([
      {
        code: 'preset/editor-read-not-overridden',
        pipeline: 'getAnyProfile',
        message:
          'preset: override for "getProfile" adds "project.withoutNote", which "getAnyProfile" does not run – the admin loads "profile" from "getAnyProfile", and an export reads it, so both get what the override leaves out',
        hint: 'override "getAnyProfile" as well, without the step when it is meant for visitors only',
      },
    ])
    expect(
      found({
        getSettings: [
          'authn.identifyUser',
          'authz.require:settings.read',
          'content.get:settings',
          'project.withoutNote',
          'authz.fields:settings?shape=item',
        ],
      }).map(({ pipeline }) => pipeline),
    ).toEqual(['getAnySettings'])
  })

  it("is not named when the editor's read is overridden too, or when nothing but the steps for visitors changed", () => {
    expect(
      found({
        getProfile: narrowed,
        getAnyProfile: [
          'authn.requireUser',
          'authz.require:profile.write',
          'content.get:profile',
          'project.withoutNote',
          'authz.fields:profile?shape=item',
        ],
      }),
    ).toEqual([])
    expect(
      found({
        getProfile: [
          'authn.identifyUser',
          'authz.require:profile.read',
          'content.get:profile?fallback=true',
          'site.resolveLinks:profile?home=start',
          'authz.fields:profile?shape=item',
        ],
      }),
    ).toEqual([])
  })
})

describe('the rate limit of the sign-in pipelines', () => {
  const mfaModule = { use: '@michaelthielemann/kestrel-mfa-totp' }

  function stepsOf(testOptions: PresetOptions, name: string): unknown {
    return checkPreset(testOptions).preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
  }

  it('limits login and setupSecondFactor without the ratelimit feature in the list', () => {
    const testOptions = options({ modules: [...baseModules, mfaModule], features: ['mfa'] })
    expect(checkPreset(testOptions).problems).toEqual([])
    expect(stepsOf(testOptions, 'login')).toEqual([
      'ratelimit.check:login',
      'ratelimit.check:loginAccount',
      'authn.login',
      'mfa.check',
      'ratelimit.rememberDevice:loginAccount',
      'events.emit:auth.loggedIn',
      'events.relay',
    ])
    expect(stepsOf(testOptions, 'setupSecondFactor')).toEqual([
      'ratelimit.check:login',
      'ratelimit.check:loginAccount',
      'mfa.startSetup',
    ])
    expect(stepsOf(testOptions, 'changePassword')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'ratelimit.check:passwordCheck',
      'authn.changePassword',
      'events.emit:user.passwordChanged',
      'events.relay',
    ])
  })

  it('composes the same preset with and without ratelimit in the list', () => {
    const listed = checkPreset(options({ modules: baseModules, features: ['ratelimit'] }))
    const unlisted = checkPreset(options({ modules: baseModules, features: [] }))
    expect(listed).toEqual(unlisted)
  })

  it('leaves the rate-limit steps out of login and setupSecondFactor with unlimitedLogin, and keeps the password-check limit', () => {
    const testOptions = options({ modules: [...baseModules, mfaModule], features: ['mfa'], unlimitedLogin: true })
    expect(checkPreset(testOptions).problems).toEqual([])
    expect(stepsOf(testOptions, 'login')).toEqual([
      'authn.login',
      'mfa.check',
      'events.emit:auth.loggedIn',
      'events.relay',
    ])
    expect(stepsOf(testOptions, 'setupSecondFactor')).toEqual(['mfa.startSetup'])
    expect(stepsOf(testOptions, 'confirmPassword')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'ratelimit.check:passwordCheck',
      'authn.confirmPassword',
    ])
  })

  it('accepts an override of login without rate-limit steps under unlimitedLogin', () => {
    const testOptions = options({
      modules: baseModules,
      features: [],
      unlimitedLogin: true,
      overrides: { login: ['authn.login', 'events.emit:auth.loggedIn', 'events.emit:auth.audited', 'events.relay'] },
    })
    expect(checkPreset(testOptions).problems).toEqual([])
  })

  it('composes without problems and without a login pipeline when login is excluded', () => {
    const testOptions = options({ modules: baseModules, features: [], exclude: ['login'] })
    expect(checkPreset(testOptions).problems).toEqual([])
    expect(stepsOf(testOptions, 'login')).toBeUndefined()
  })

  it('refuses a module list without ratelimit-memory, unlimitedLogin or not, naming presetModuleConfig()', () => {
    const withoutLimit = baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-ratelimit-memory')
    const message =
      'preset: every instance needs module "@michaelthielemann/kestrel-ratelimit-memory" – it limits sign-ins and password checks per address and per account – use presetModuleConfig()'
    for (const unlimitedLogin of [false, true]) {
      const testOptions = options({ modules: withoutLimit, features: [], unlimitedLogin })
      expect(checkPreset(testOptions).problems).toEqual([{ code: 'preset/missing-ratelimit', message }])
      expect(() => definePreset(testOptions)).toThrow(message)
    }
  })
})

describe('write companion steps an override drops', () => {
  const revisionsModule = { use: '@michaelthielemann/kestrel-revisions-default' }
  const referencesModule = {
    use: '@michaelthielemann/kestrel-references-default',
    config: { targets: { pages: { content: 'pages' }, media: { media: true } }, schemas: { 'pages.body': 'x' } },
  }
  const collections = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
    news: { kind: 'multi', fields: { title: {}, status: {} } },
  }
  const updateNewsWithoutRevision = [
    'authn.requireUser',
    'authz.requireRole',
    'authz.require:news.write',
    { atomic: ['content.complete:news', 'content.update:news?expectedUpdatedAt=required'] },
    'events.emit:news.updated',
    'events.relay',
  ]

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function companionProblems(testOptions: PresetOptions): { pipeline?: string; message: string }[] {
    return checkPreset(testOptions)
      .problems.filter((problem) => problem.code === 'preset/override-drops-write-companion')
      .map(({ pipeline, message }) => (pipeline === undefined ? { message } : { pipeline, message }))
  }

  it('reports an override of updateNews without revisions.record:news as a problem, and definePreset throws it', () => {
    const testOptions = options({
      modules: [...baseModules, revisionsModule],
      features: ['revisions'],
      collections,
      unlimitedLogin: true,
      overrides: { updateNews: updateNewsWithoutRevision },
    })
    const { problems, warnings } = checkPreset(testOptions)
    expect(problems.map((problem) => problem.code)).toEqual(['preset/override-drops-write-companion'])
    expect(warnings).toEqual([])
    const message =
      'preset: override for "updateNews" drops "revisions.record:news" – a save through it records no revision; keep it, or exclude the pipeline and define your own'
    expect(companionProblems(testOptions)).toEqual([{ pipeline: 'updateNews', message }])
    expect(() => definePreset(testOptions)).toThrow(message)
  })

  it('says nothing about the same override when the revisions feature is off', () => {
    expect(
      companionProblems(
        options({
          modules: baseModules,
          features: [],
          collections,
          unlimitedLogin: true,
          overrides: { updateNews: updateNewsWithoutRevision },
        }),
      ),
    ).toEqual([])
  })

  it('names the reference index steps of a write and of a delete', () => {
    const features = ['references']
    const modules = [...baseModules, referencesModule]
    const testOptions = options({
      modules,
      features,
      collections,
      unlimitedLogin: true,
      overrides: {
        updatePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.write',
          'validate.check:pages.body',
          'validate.sanitize:pages.body',
          'validate.check:pages.body',
          {
            atomic: [
              'references.check:pages',
              'content.update:pages?expectedUpdatedAt=required',
              'site.indexPath:pages',
            ],
          },
          'site.announcePaths',
          'events.emit:page.updated',
          'events.relay',
        ],
        deletePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.delete',
          { atomic: ['references.guard:pages', 'content.remove:pages', 'site.indexPath:pages'] },
          'site.announcePaths',
          'events.emit:page.deleted',
          'events.relay',
        ],
      },
    })
    expect(
      companionProblems(testOptions).map((problem) => [
        problem.pipeline,
        problem.message.match(/drops "([^"]+)"/)?.[1],
      ]),
    ).toEqual([
      ['updatePage', 'references.index:pages'],
      ['deletePage', 'references.unindex:pages'],
    ])
  })

  it('leaves a dropped validate.sanitize: step to the guard problem alone', () => {
    const steps = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'validate.check:pages.body',
      { atomic: ['content.complete:pages', 'content.update:pages?expectedUpdatedAt=required', 'site.indexPath:pages'] },
      'site.announcePaths',
      'events.emit:page.updated',
      'events.relay',
    ]
    const testOptions = options({
      modules: baseModules,
      features: [],
      collections,
      unlimitedLogin: true,
      overrides: { updatePage: steps },
    })
    expect(companionProblems(testOptions)).toEqual([])
    expect(checkPreset(testOptions).problems.map((problem) => problem.code)).toEqual(['preset/override-drops-guard'])
  })
})

describe('a configured module whose feature is off', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is collected as a warning with a code, and checkPreset logs nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { problems, warnings } = checkPreset({
      modules: [...baseModules, { use: '@michaelthielemann/kestrel-mfa-totp' }],
      features: [],
      unlimitedLogin: true,
    })
    expect(problems).toEqual([])
    expect(warnings).toEqual([
      {
        code: 'preset/module-without-feature',
        message:
          'preset: module "@michaelthielemann/kestrel-mfa-totp" is configured but feature "mfa" is not enabled, so its pipelines and steps are not wired',
        hint: 'add "mfa" to features, or remove the module',
      },
    ])
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('a field schema no write pipeline checks', () => {
  const ratingSchema = { type: 'integer', minimum: 1, maximum: 5 }
  const fieldTypes = { rating: { storage: 'number' as const, schema: ratingSchema } }
  const collections = {
    news: { kind: 'multi' as const, fields: { title: { type: 'text' }, rating: { type: 'rating' } } },
  }
  const validated = [
    ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'news.rating': ratingSchema } } },
  ]
  const base = { modules: validated, features: [], collections, unlimitedLogin: true }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function unchecked(testOptions: PresetOptions): { pipeline?: string; message: string }[] {
    return checkPreset(testOptions)
      .problems.filter((problem) => problem.code === 'preset/unchecked-field-schema')
      .map(({ pipeline, message }) => (pipeline === undefined ? { message } : { pipeline, message }))
  }

  it('reports a problem per write pipeline when definePreset() is not given the field type, and definePreset() throws', () => {
    const testOptions = options(base)
    expect(unchecked(testOptions)).toEqual(
      ['createNews', 'updateNews'].map((pipeline) => ({
        pipeline,
        message: `preset: module "@michaelthielemann/kestrel-validate-jsonschema" has a schema for "news.rating", but pipeline "${pipeline}" never runs "validate.check:news.rating" – the field is saved unchecked; when the schema comes from a field type, pass the same fieldTypes to definePreset() as to presetModuleConfig(), otherwise run the step in an override of "${pipeline}"`,
      })),
    )
    expect(checkPreset(testOptions).warnings.map((warning) => warning.code)).not.toContain(
      'preset/unchecked-field-schema',
    )
    expect(() => definePreset(testOptions)).toThrow(
      /has a schema for "news\.rating", but pipeline "createNews" never runs "validate\.check:news\.rating"/,
    )
  })

  it('stays silent once definePreset() gets the field type', () => {
    expect(unchecked(options({ ...base, fieldTypes }))).toEqual([])
  })

  it('skips an excluded pipeline', () => {
    expect(unchecked(options({ ...base, exclude: ['updateNews'] })).map((warning) => warning.pipeline)).toEqual([
      'createNews',
    ])
  })

  it('accepts an override that runs the step itself', () => {
    const createNews = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.write',
      'validate.check:news.rating',
      { atomic: ['content.create:news'] },
      'events.emit:news.created',
    ]
    expect(unchecked(options({ ...base, overrides: { createNews } })).map((warning) => warning.pipeline)).toEqual([
      'updateNews',
    ])
  })

  it('leaves an override that drops the composed step to the guard problem', () => {
    const createNews = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.write',
      { atomic: ['content.complete:news?origin=new', 'content.create:news'] },
      'events.emit:news.created',
    ]
    const { problems, warnings } = checkPreset(options({ ...base, fieldTypes, overrides: { createNews } }))
    expect(problems.map((problem) => problem.code)).not.toContain('preset/unchecked-field-schema')
    expect(warnings).toEqual([])
    expect(problems.map((problem) => problem.code).sort()).toEqual([
      'preset/override-drops-guard',
      'preset/override-drops-relay',
    ])
  })

  it('reads every validate-jsonschema entry, not only the first', () => {
    const modules = [
      ...validated.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
      ...validated.filter((entry) => entry.use === '@michaelthielemann/kestrel-validate-jsonschema'),
    ]
    expect(unchecked(options({ ...base, modules })).map((warning) => warning.pipeline)).toEqual([
      'createNews',
      'updateNews',
    ])
  })

  it('ignores a schema file, a key naming no field of the model and a collection the preset is not given', () => {
    const modules = [
      ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: {
          schemas: {
            'news.rating': '/srv/app/schemas/news.rating.json',
            'news.extra': ratingSchema,
            'events.rating': ratingSchema,
            plain: ratingSchema,
          },
        },
      },
    ]
    expect(unchecked(options({ ...base, modules }))).toEqual([])
  })
})

describe('a date range field checked with a schema for another mode', () => {
  const collections = {
    news: { kind: 'multi' as const, fields: { title: { type: 'text' }, hours: { type: 'dateRange' } } },
  }
  const collectionsUi = { news: { fieldOverrides: { hours: { options: { mode: 'time' } } } } }

  function withSchemas(schemas: Record<string, unknown>): PresetOptions['modules'] {
    return [
      ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas } },
    ]
  }

  function mismatches(testOptions: PresetOptions): string[] {
    return checkPreset(testOptions)
      .problems.filter((problem) => problem.code === 'preset/date-range-schema')
      .map((problem) => problem.message)
  }

  it('reports the field when presetSchemas() was given the collection UI and definePreset() was not', () => {
    const schemas = presetSchemas({ features: [], collections, collectionsUi })
    const testOptions = options({ modules: withSchemas(schemas), features: [], collections, unlimitedLogin: true })

    expect(mismatches(testOptions)).toEqual([
      'preset: module "@michaelthielemann/kestrel-validate-jsonschema" checks the date range field "news.hours" with a schema for another mode or required setting than the preset derives – pass the same collectionsUi and fieldTypes to definePreset() as to presetSchemas() or presetModuleConfig()',
    ])
    expect(() => definePreset(testOptions)).toThrow(/date range field "news\.hours"/)
  })

  it('reports the field when definePreset() was given the collection UI and presetSchemas() was not', () => {
    const schemas = presetSchemas({ features: [], collections })
    expect(
      mismatches(
        options({ modules: withSchemas(schemas), features: [], collections, collectionsUi, unlimitedLogin: true }),
      ),
    ).toHaveLength(1)
  })

  it('stays silent when both get the same collection UI', () => {
    const schemas = presetSchemas({ features: [], collections, collectionsUi })
    expect(
      mismatches(
        options({ modules: withSchemas(schemas), features: [], collections, collectionsUi, unlimitedLogin: true }),
      ),
    ).toEqual([])
  })
})

describe('checkPreset: module configs that do not parse or leave keys out', () => {
  const queue = '@michaelthielemann/kestrel-events-queue'
  const deliveryStatic = '@michaelthielemann/kestrel-delivery-static'
  const collections = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
  } as const

  function codes(modules: readonly { use: string; config?: unknown }[], features: PresetOptions['features']): string[] {
    const { problems, warnings } = checkPreset({ modules, features, collections, unlimitedLogin: true })
    return [...problems, ...warnings].map((entry) => entry.code)
  }

  const withoutBus = baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-events-direct')

  it('does not throw for module configs of the wrong shape', () => {
    const broken: { use: string; config?: unknown }[] = [
      ...withoutBus,
      { use: queue, config: { lanes: 'pages', relayPipelines: 3, delayMs: [] } },
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
      { use: deliveryStatic, config: { dependencies: 'events', prefix: 3 } },
      { use: '@michaelthielemann/kestrel-site-default', config: { routes: 'all', prefixPrimary: 'yes' } },
      { use: '@michaelthielemann/kestrel-replication-sqlite', config: { prefix: 7 } },
    ]
    expect(() =>
      checkPreset({ modules: broken, features: ['delivery', 'eventsQueue'], collections, unlimitedLogin: true }),
    ).not.toThrow()
    for (const config of [null, 'x', 1, []]) {
      expect(() =>
        checkPreset({
          modules: [...withoutBus, { use: queue, config }, { use: deliveryStatic, config }],
          features: ['delivery', 'eventsQueue'],
          collections,
          unlimitedLogin: true,
        }),
      ).not.toThrow()
    }
  })

  it("reports nothing about delayMs, relayPipelines or lanes a queue leaves out, nor about dependencies a delivery leaves out, that the backend's defaults would fill", () => {
    const delivery = [{ use: '@michaelthielemann/kestrel-renderer-nuxt' }]
    const parsing = { use: deliveryStatic, config: { types: { pages: { omitHiddenBlocks: ['body'] } } } }
    const bare = [...withoutBus, { use: queue }, ...delivery, parsing]
    expect(codes(bare, ['delivery', 'eventsQueue'])).toEqual([
      'preset/render-mode-needs-events',
      'preset/page-renders-lane',
      'preset/index-exports-lane',
    ])
    const withoutQueue = [...baseModules, ...delivery, parsing]
    expect(codes(withoutQueue, ['delivery'])).toEqual([])
  })

  it('takes a delivery that does not parse and names no render mode for one that renders in the background', () => {
    const delivery = [{ use: '@michaelthielemann/kestrel-renderer-nuxt' }]
    const unparsed = { use: deliveryStatic, config: {} }
    expect(codes([...withoutBus, { use: queue }, ...delivery, unparsed], ['delivery', 'eventsQueue'])).toContain(
      'preset/render-mode-needs-events',
    )
    expect(codes([...baseModules, ...delivery, unparsed], ['delivery'])).toEqual([])
    const delayed = { use: deliveryStatic, config: { dependencies: { indexesDelayMs: 5000 } } }
    expect(codes([...baseModules, ...delivery, delayed], ['delivery'])).toContain('preset/index-export-delays')
    expect(
      codes(
        [
          ...withoutBus,
          { use: queue },
          ...delivery,
          { use: deliveryStatic, config: { dependencies: { render: 'events' } } },
        ],
        ['delivery', 'eventsQueue'],
      ),
    ).not.toContain('preset/render-mode-needs-events')
  })
})

describe('settings.mounts page references', () => {
  const collections = {
    settings: { kind: 'single' as const, fields: { title: { type: 'text' } } },
    pages: {
      kind: 'multi' as const,
      fields: {
        slug: { type: 'slug' },
        title: { type: 'text' },
        status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        body: { type: 'json' },
      },
    },
    blog: {
      kind: 'multi' as const,
      mount: true,
      fields: {
        slug: { type: 'slug' },
        title: { type: 'text' },
        status: { type: 'enum', options: ['draft', 'finished', 'published'] },
      },
    },
  }
  const targets = { pages: { content: 'pages' }, media: { media: true } }
  const unmarkedMounts = {
    type: 'object',
    properties: { blog: { type: ['string', 'null'] } },
    additionalProperties: false,
  }
  const markedMounts = {
    type: 'object',
    properties: { blog: { type: ['string', 'null'], 'x-kestrel-ref': 'pages' } },
    additionalProperties: false,
  }

  function withMounts(mounts: unknown): PresetOptions {
    const schemas = { 'pages.body': '/srv/app/.nuxt/kestrel/pages.body.json', 'settings.mounts': mounts }
    return {
      modules: [
        ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
        { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas } },
        { use: '@michaelthielemann/kestrel-references-default', config: { targets, schemas } },
      ],
      features: ['references'],
      collections,
      unlimitedLogin: true,
    }
  }

  it('collects a settings.mounts schema whose mounted collection carries no page reference mark, naming the collection', () => {
    const { problems, warnings } = checkPreset(withMounts(unmarkedMounts))
    expect(problems.map((problem) => problem.code)).not.toContain('preset/mounts-unmarked')
    const found = warnings.filter((warning) => warning.code === 'preset/mounts-unmarked')
    expect(found.map((warning) => warning.message)).toEqual([
      expect.stringContaining('in validate-jsonschema config lacks "x-kestrel-ref": "pages" on "blog"'),
      expect.stringContaining('in references-default config'),
    ])
    expect(() => definePreset(withMounts(unmarkedMounts))).not.toThrow()
  })

  it('warns once for the references-default entry alone when only its settings.mounts schema lacks the mark', () => {
    const options = withMounts(markedMounts)
    const stale = {
      ...options,
      modules: options.modules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-references-default'
          ? {
              use: entry.use,
              config: {
                targets,
                schemas: { 'pages.body': '/srv/app/.nuxt/kestrel/pages.body.json', 'settings.mounts': unmarkedMounts },
              },
            }
          : entry,
      ),
    }
    const found = checkPreset(stale).warnings.filter((warning) => warning.code === 'preset/mounts-unmarked')
    expect(found).toHaveLength(1)
    expect(found[0]?.message).toContain('in references-default config')
  })

  it('accepts a settings.mounts schema that marks every mounted collection as a page reference', () => {
    const { problems, warnings } = checkPreset(withMounts(markedMounts))
    expect([...problems, ...warnings].map((item) => item.code)).not.toContain('preset/mounts-unmarked')
  })

  it('marks every mounted collection in the schema the preset derives', () => {
    const schemas = presetSchemas({ features: ['references'], collections })
    expect(schemas['settings.mounts']).toMatchObject({ properties: { blog: { 'x-kestrel-ref': 'pages' } } })
  })
})

describe("the accept option of a collection's media field override", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const talks = {
    talks: { kind: 'multi', fields: { title: { type: 'text' }, recording: { type: 'ref', to: 'media' } } },
  }
  const withAccept = (accept: unknown) =>
    options({
      modules: baseModules,
      features: [],
      unlimitedLogin: true,
      collections: talks,
      collectionsUi: { talks: { fieldOverrides: { recording: { options: { accept } } } } },
    })

  it('refuses to boot on a list entry that is not a media type, naming the collection and the field', () => {
    const { problems } = checkPreset(withAccept(['video/mp4', 'mp4']))
    expect(problems).toEqual([
      {
        code: 'preset/media-accept-invalid',
        message:
          'preset: collectionsUi "talks" field "recording" accept entry "mp4" is not a media type such as "video/mp4" or a wildcard such as "video/*"',
      },
    ])
    expect(() => definePreset(withAccept([]))).toThrow(
      'preset: collectionsUi "talks" field "recording" accept must name at least one media type',
    )
  })

  it('boots with a single string other than the shorthands and warns with the array form', () => {
    clearHostWarnings()
    const { problems, warnings } = checkPreset(withAccept('video'))
    expect(problems).toEqual([])
    expect(warnings).toEqual([
      {
        code: 'preset/media-accept-legacy',
        message:
          'preset: collectionsUi "talks" field "recording": accept "video" is taken as "any", so the field takes every file',
        hint: 'write a list of media types such as accept: ["video/*"] to limit it',
      },
    ])
    expect(() => definePreset(withAccept('video'))).not.toThrow()
    expect(collectedHostWarnings().map((warning) => warning.message)).toContain(warnings[0]?.message)
  })

  it('accepts a valid list and the shorthands without a finding', () => {
    for (const accept of [['video/*'], ['image/png', 'video/mp4'], 'image', 'any']) {
      const { problems, warnings } = checkPreset(withAccept(accept))
      expect({ accept, problems, warnings }).toEqual({ accept, problems: [], warnings: [] })
    }
  })

  it('names a media field in the rows of a repeater with its path', () => {
    const rows = {
      type: 'repeater',
      options: {
        fields: {
          picture: { type: 'media', options: { accept: ['mp4'] } },
          steps: { type: 'repeater', options: { fields: { clip: { type: 'media', options: { accept: 'video' } } } } },
        },
      },
    }
    const { problems, warnings } = checkPreset(
      options({
        modules: baseModules,
        features: [],
        unlimitedLogin: true,
        collections: { talks: { kind: 'multi', fields: { title: { type: 'text' }, items: { type: 'json' } } } },
        collectionsUi: { talks: { fieldOverrides: { items: rows } } },
      }),
    )
    expect(
      problems.filter((problem) => problem.code === 'preset/media-accept-invalid').map((problem) => problem.message),
    ).toEqual([
      'preset: collectionsUi "talks" field "items.picture" accept entry "mp4" is not a media type such as "video/mp4" or a wildcard such as "video/*"',
    ])
    expect(
      warnings.filter((warning) => warning.code === 'preset/media-accept-legacy').map((warning) => warning.message),
    ).toEqual([
      'preset: collectionsUi "talks" field "items.steps.clip": accept "video" is taken as "any", so the field takes every file',
    ])
  })

  it('leaves the options of a field that is not a media field alone', () => {
    const { problems } = checkPreset(
      options({
        modules: baseModules,
        features: [],
        unlimitedLogin: true,
        collections: talks,
        collectionsUi: { talks: { fieldOverrides: { title: { options: { accept: [] } } } } },
      }),
    )
    expect(problems).toEqual([])
  })
})

describe('a field that holds files or entries in a column the reference index does not read', () => {
  const stamp = { storage: 'text' as const, schema: { type: 'string', 'x-kestrel-ref': 'media' } }
  const card = {
    storage: 'json' as const,
    schema: { type: 'object', properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' } } },
  }
  const talks = {
    talks: {
      kind: 'multi',
      fields: {
        title: { type: 'text' },
        poster: { type: 'ref', to: 'media' },
        files: { type: 'json' },
        badge: { type: 'stamp' },
        teaser: { type: 'card' },
      },
    },
  }
  const checked = (fieldOverrides: Record<string, unknown>, features: PresetOptions['features'] = ['references']) =>
    checkPreset(
      options({
        modules: baseModules,
        features,
        unlimitedLogin: true,
        collections: talks,
        collectionsUi: boundaryCast<PresetOptions['collectionsUi']>({ talks: { fieldOverrides } }, 'json'),
        fieldTypes: { stamp, card },
      }),
    )
  const unindexed = (found: ReturnType<typeof checked>) =>
    found.warnings.filter((warning) => warning.code === 'preset/reference-not-indexed')
  const says = (field: string, type: string) =>
    `preset: the field "talks.${field}" holds files or entries as the type "${type}", but the model stores it as text, which the reference index does not read: what the field uses can be deleted, and the server does not check the type of its file`
  const declared = {
    code: 'preset/reference-not-indexed',
    message: says('badge', 'stamp'),
    hint: 'store the type "stamp" as json in shared/field-types.ts',
  }

  it('warns about a text field shown as media, without stopping the start', () => {
    const found = checked({ title: { type: 'media' } })
    expect(unindexed(found)).toEqual([
      {
        code: 'preset/reference-not-indexed',
        message: says('title', 'media'),
        hint: 'declare the field as { type: "ref", to: "media" } or as json in the content model',
      },
      declared,
    ])
    expect(found.problems.filter((problem) => problem.code === 'preset/reference-not-indexed')).toEqual([])
  })

  it('warns about a text field shown as a declared type that marks references, and about a field of such a type stored as text', () => {
    expect(unindexed(checked({ title: { type: 'card' } }))).toEqual([
      {
        code: 'preset/reference-not-indexed',
        message: says('title', 'card'),
        hint: 'declare the field as json in the content model',
      },
      declared,
    ])
  })

  it('accepts the fields the index reads, and says nothing where the preset has no index', () => {
    expect(unindexed(checked({ files: { type: 'media' }, poster: { type: 'media' } }))).toEqual([declared])
    expect(unindexed(checked({ title: { type: 'media' } }, []))).toEqual([])
  })
})

describe('the condition of a collection field override', () => {
  const talks = {
    talks: {
      kind: 'multi',
      fields: { title: { type: 'text' }, url: { type: 'text' }, items: { type: 'json' }, venue: { type: 'json' } },
    },
  }
  const withOverrides = (fieldOverrides: Record<string, unknown>) =>
    options({
      modules: baseModules,
      features: [],
      unlimitedLogin: true,
      collections: talks,
      collectionsUi: boundaryCast<PresetOptions['collectionsUi']>({ talks: { fieldOverrides } }, 'json'),
    })

  it('refuses to boot on a pattern that is not valid with the u flag, naming the collection and the field', () => {
    const { problems } = checkPreset(
      withOverrides({ url: { condition: { field: 'title', op: { regexp: '^a\\-b$' } } } }),
    )
    expect(problems).toEqual([
      {
        code: 'preset/field-condition-invalid',
        message:
          'preset: collectionsUi "talks" field "url" cannot be shown, because its condition matches "title" against /^a\\-b$/, which is not a valid pattern with the u flag; rewrite the pattern so it is valid with the u flag',
      },
    ])
    expect(() =>
      definePreset(withOverrides({ url: { condition: { not: { field: 'title', op: { regexp: '\\-' } } } } })),
    ).toThrow(/collectionsUi "talks" field "url" cannot be shown/)
  })

  it('warns that a required field with a condition stays required while it is hidden', () => {
    const required = {
      talks: {
        kind: 'multi',
        fields: { title: { type: 'text' }, url: { type: 'text', required: true }, note: { type: 'text' } },
      },
    }
    const condition = { field: 'title', is: 'x' }
    const { warnings } = checkPreset(
      options({
        modules: baseModules,
        features: [],
        unlimitedLogin: true,
        collections: required,
        collectionsUi: boundaryCast<PresetOptions['collectionsUi']>(
          { talks: { fieldOverrides: { url: { condition }, note: { condition } } } },
          'json',
        ),
      }),
    )
    expect(warnings.filter((warning) => warning.code === 'preset/field-condition-required')).toEqual([
      {
        code: 'preset/field-condition-required',
        message:
          'preset: collectionsUi "talks" field "url" has a condition and is required, so saving is refused while the field is empty and hidden',
        hint: 'make the field optional, or drop the condition',
      },
    ])
  })

  it("checks the fields nested in a repeater's options and in a group's fields", () => {
    const bad = { field: './note', op: { regexp: '\\-' } }
    const { problems } = checkPreset(
      withOverrides({
        items: {
          type: 'repeater',
          options: { fields: { note: { type: 'text' }, link: { type: 'text', condition: bad } } },
        },
        venue: { fields: { city: { type: 'text', condition: bad } } },
      }),
    )
    expect(
      problems.filter((problem) => problem.code === 'preset/field-condition-invalid').map((problem) => problem.message),
    ).toEqual([
      expect.stringContaining('field "items.link" cannot be shown'),
      expect.stringContaining('field "venue.city" cannot be shown'),
    ])
  })

  it('reports a condition of the wrong shape as a problem of its own instead of failing on it', () => {
    const { problems } = checkPreset(
      withOverrides({ url: { condition: { and: 'x' } }, title: { condition: { op: { eq: 1 } } } }),
    )
    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringContaining(
        'field "url" cannot be shown, because its condition is not one the admin can evaluate: "and" of its condition does not hold a list of conditions',
      ),
      expect.stringContaining(
        'field "title" cannot be shown, because its condition is not one the admin can evaluate: a rule of its condition names no "field"',
      ),
    ])
  })

  it('boots with a pattern valid with the u flag', () => {
    expect(
      checkPreset(withOverrides({ url: { condition: { field: 'title', op: { regexp: '^\\p{Lu}' } } } })).problems,
    ).toEqual([])
  })
})
