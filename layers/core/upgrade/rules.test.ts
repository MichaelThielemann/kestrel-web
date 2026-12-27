import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { overrideDriftRule, presetProblemsRule, relationSettingsRule } from './rules'

const FILE = '/fake/kestrel.config.ts'

const presetOptions = {
  modules: [
    { use: '@michaelthielemann/kestrel-authn-multi' },
    { use: '@michaelthielemann/kestrel-authz-roles' },
    { use: '@michaelthielemann/kestrel-content-default' },
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
    { use: '@michaelthielemann/kestrel-media-default' },
    { use: '@michaelthielemann/kestrel-events-inmemory' },
    { use: '@michaelthielemann/kestrel-events-direct' },
    { use: '@michaelthielemann/kestrel-references-default' },
    { use: '@michaelthielemann/kestrel-links-default' },
  ],
  features: ['references', 'links'],
  collections: {
    pages: {
      kind: 'multi',
      fields: {
        slug: { type: 'slug', required: true, unique: true, localized: true },
        title: { type: 'text', required: true, localized: true },
        body: { type: 'json', localized: true },
      },
    },
  },
}

function contextFor(
  overrides: Record<string, string[]>,
  problems: { code: string; pipeline?: string; message: string; hint?: string }[] = [],
): RuleContext {
  const authz = {
    use: '@michaelthielemann/kestrel-authz-roles',
    config: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read', 'media.read'] },
  }
  const project: LoadedProject = {
    input: {
      config: { modules: [authz], triggers: [], http: null },
      modules: {},
      pipelines: Object.entries(overrides).map(([name, steps]) => ({ name, steps })),
    },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [{ file: FILE, pipelines: Object.keys(overrides) }],
    data: { presetProblems: problems, presetOptions: { ...presetOptions, overrides } },
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: () => undefined,
    answers: new Map(),
  }
}

describe('presetProblemsRule', () => {
  it("reports every problem the preset's composition check found as a manual error, whatever its code", async () => {
    const problems = [
      {
        code: 'preset/override-drops-atomic-group',
        pipeline: 'updatePage',
        message: 'preset: override for "updatePage" drops the atomic group',
      },
      { code: 'preset/index-exports-lane', message: 'preset: the queue has no indexes lane' },
    ]
    const findings = await presetProblemsRule.check(contextFor({}, problems))
    expect(
      findings.map((finding) => [finding.rule, finding.severity, finding.fix.kind, finding.where.pipeline]),
    ).toEqual([
      ['preset/override-drops-atomic-group', 'error', 'manual', 'updatePage'],
      ['preset/index-exports-lane', 'error', 'manual', undefined],
    ])
    expect(findings[0]?.message).toBe(problems[0]?.message)
  })

  it('suggests the fix a problem states', async () => {
    const findings = await presetProblemsRule.check(
      contextFor({}, [{ code: 'preset/relation-many', message: 'preset: a cause', hint: 'a fix' }]),
    )
    expect(findings[0]).toMatchObject({ message: 'preset: a cause', suggestion: 'a fix' })
  })

  it('says nothing without problems or without loaded preset data', async () => {
    expect(await presetProblemsRule.check(contextFor({}))).toEqual([])
    const bare = contextFor({})
    expect(await presetProblemsRule.check({ ...bare, project: { ...bare.project, data: undefined } })).toEqual([])
  })
})

describe('relationSettingsRule', () => {
  it('reports the relation settings without effect the composition warns about, as a warning with its fix', async () => {
    const context = contextFor({})
    const presetWarnings = [
      { code: 'preset/relation-settings-unused', message: 'preset: a cause', hint: 'a fix' },
      { code: 'preset/media-accept-legacy', message: 'preset: another', hint: 'another fix' },
    ]
    const findings = await relationSettingsRule.check({
      ...context,
      project: { ...context.project, data: { presetProblems: [], presetWarnings } },
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/relation-settings-unused',
      severity: 'warning',
      message: 'preset: a cause',
      suggestion: 'a fix',
      fix: { kind: 'manual' },
    })
  })
})

describe('overrideDriftRule', () => {
  it("names the steps of the preset's default an override lacks, as information", async () => {
    const findings = await overrideDriftRule.check(
      contextFor({
        updatePage: [
          'authn.requireUser',
          'authz.require:pages.write',
          'content.update:pages?expectedUpdatedAt=required',
        ],
      }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/override-drift',
      severity: 'info',
      where: { pipeline: 'updatePage' },
      fix: { kind: 'none' },
    })
    expect(findings[0]?.message).toContain("which the preset's default runs")
  })

  it("leaves the field step of a public read to the preset's own check", async () => {
    expect(
      await overrideDriftRule.check(
        contextFor({ getMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.get'] }),
      ),
    ).toEqual([])
  })

  it('names the path steps an override of a page read or write lacks', async () => {
    const read = await overrideDriftRule.check(
      contextFor({ listPages: ['authn.identifyUser', 'authz.require:pages.read', 'content.list:pages'] }),
    )
    expect(read).toHaveLength(1)
    expect(read[0]?.message).toContain('"site.attachPaths:pages')
    const write = await overrideDriftRule.check(
      contextFor({
        updatePage: [
          'authn.requireUser',
          'authz.require:pages.write',
          'content.update:pages?expectedUpdatedAt=required',
        ],
      }),
    )
    expect(write[0]?.message).toContain('"site.announcePaths"')
  })

  it('names the field step an override replaces with the field step of another resource', async () => {
    const findings = await overrideDriftRule.check(
      contextFor({
        getMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.get', 'authz.fields:pages?shape=item'],
      }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]?.message).toContain('"authz.fields:media?shape=item"')
  })

  it("leaves the write companions an override drops to the preset's own warning and names only the others", async () => {
    const ctx = contextFor({
      setRedirects: [
        'authn.requireUser',
        'authz.requireRole',
        'authz.require:redirects.write',
        'validate.check:redirects.rules',
        'content.set:redirects?expectedUpdatedAt=required',
      ],
    })
    const data = boundaryCast<{ presetOptions: { modules: unknown[]; features: string[] } }>(ctx.project.data, 'json')
    data.presetOptions = {
      ...data.presetOptions,
      modules: [...data.presetOptions.modules, { use: '@michaelthielemann/kestrel-redirects-default' }],
      features: [...data.presetOptions.features, 'redirects'],
    }
    const findings = await overrideDriftRule.check(ctx)
    expect(findings.map((finding) => finding.message)).toEqual([
      'override for "setRedirects" lacks "authz.keepFields:redirects", "redirects.validate", "redirects.export", which the preset\'s default runs',
    ])
  })

  it('names the step that asks what is delivered in an override that lists the redirects', async () => {
    const ctx = contextFor({
      refreshRedirects: [
        'redirects.skipCurrent',
        'events.emit:redirects.autoRecorded',
        'redirects.export',
        'events.relay',
      ],
    })
    const data = boundaryCast<{ presetOptions: { modules: unknown[]; features: string[] } }>(ctx.project.data, 'json')
    data.presetOptions = {
      ...data.presetOptions,
      modules: [
        ...data.presetOptions.modules,
        { use: '@michaelthielemann/kestrel-redirects-default', config: { waitForDelivery: true } },
      ],
      features: [...data.presetOptions.features, 'redirects', 'delivery'],
    }
    const findings = await overrideDriftRule.check(ctx)
    expect(findings.map((finding) => finding.message)).toEqual([
      'override for "refreshRedirects" lacks "delivery.deliveredPaths", which the preset\'s default runs',
    ])
  })

  it("leaves the guard steps an override drops to the preset's own warning and names only the others", async () => {
    expect(await overrideDriftRule.check(contextFor({ listUsers: ['authz.requireRole', 'authn.listUsers'] }))).toEqual(
      [],
    )
    const findings = await overrideDriftRule.check(
      contextFor({ setPassword: ['authz.requireRole', 'authn.setPassword'] }),
    )
    expect(findings.map((finding) => finding.message)).toEqual([
      'override for "setPassword" lacks "events.emit:user.passwordSet", "events.relay", which the preset\'s default runs',
    ])
  })

  it('says nothing without overrides', async () => {
    expect(await overrideDriftRule.check(contextFor({}))).toEqual([])
  })
})
