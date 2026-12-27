import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import type { KestrelConfigInput } from '@michaelthielemann/kestrel'
import { definePreset } from '../pipelines/index'
import { cronTimeZoneRule } from './cronTimeZoneRule'

const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const options = { modules, features: [] }

function contextFor(
  triggers: KestrelConfigInput['triggers'],
  extra: { siteTimeZone?: string; projectCronTimeZone?: string; presetOptions?: Record<string, unknown> } = {},
): RuleContext {
  const project: LoadedProject = {
    input: {
      config: {
        modules: [],
        triggers,
        http: null,
        ...(extra.siteTimeZone === undefined
          ? {}
          : { cron: { timezone: extra.projectCronTimeZone ?? extra.siteTimeZone } }),
      },
      modules: {},
      pipelines: [],
    },
    kind: 'kestrel-web',
    configFile: '/fake/kestrel.config.ts',
    moduleFiles: new Map(),
    pipelineFiles: [],
    data: { presetProblems: [], ...extra },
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

const presetTriggers = definePreset(options).triggers

describe('config/cron-time-zone', () => {
  it("names the project's own schedules that move with the site time zone, and the hours of the clock change", async () => {
    const findings = await cronTimeZoneRule.check(
      contextFor(
        [...presetTriggers, { cron: '30 2 * * *', pipeline: 'mailDigest' }, { cron: '0 6 * * 1', pipeline: 'weekly' }],
        { presetOptions: options },
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ rule: 'config/cron-time-zone', severity: 'warning', fix: { kind: 'manual' } })
    expect(findings[0]?.message).toContain('"30 2 * * *" (mailDigest), "0 6 * * 1" (weekly)')
    expect(findings[0]?.message).not.toContain('cleanupSessions')
    expect(findings[0]?.message).toContain('does not run')
    expect(findings[0]?.message).toContain('runs twice')
    expect(findings[0]?.suggestion).toContain('cron: { timezone: "UTC" }')
    expect(findings[0]?.docs).toContain('#config-cron-time-zone')
  })

  it('names a schedule of the preset that the project changed', async () => {
    const changed = { ...options, schedules: { cleanupSessions: '15 2 * * *' } }
    const findings = await cronTimeZoneRule.check(
      contextFor(definePreset(changed).triggers, { presetOptions: changed }),
    )
    expect(findings[0]?.message).toContain('"15 2 * * *" (cleanupSessions)')
  })

  it('reads every schedule of a project without a preset as its own', async () => {
    const findings = await cronTimeZoneRule.check(contextFor([{ cron: '0 3 * * *', pipeline: 'nightly' }]))
    expect(findings[0]?.message).toContain('"0 3 * * *" (nightly)')
  })

  it('still lists a schedule when only the site zone reached the loaded config', async () => {
    const findings = await cronTimeZoneRule.check(
      contextFor([{ cron: '0 3 * * *', pipeline: 'nightly' }], { siteTimeZone: 'Europe/Berlin' }),
    )
    expect(findings[0]?.message).toContain('"0 3 * * *" (nightly)')
  })

  it.each([
    ['Asia/Kolkata', '0 * * * *'],
    ['Asia/Kathmandu', '*/10 * * * *'],
    ['Australia/Lord_Howe', '0 * * * *'],
  ])('lists an hourly schedule whose minutes move in %s', async (siteTimeZone, cron) => {
    const findings = await cronTimeZoneRule.check(contextFor([{ cron, pipeline: 'hourly' }], { siteTimeZone }))
    expect(findings[0]?.message).toContain(`"${cron}" (hourly)`)
  })

  it.each([
    ["the preset's schedules only", contextFor(presetTriggers, { presetOptions: options })],
    ['a schedule that runs every hour alike', contextFor([{ cron: '*/10 * * * *', pipeline: 'poll' }])],
    [
      'a project that names the zone itself',
      contextFor([{ cron: '0 3 * * *', pipeline: 'nightly' }], {
        siteTimeZone: 'Europe/Berlin',
        projectCronTimeZone: 'UTC',
      }),
    ],
    [
      'an hourly schedule in a zone of whole hours',
      contextFor([{ cron: '0 * * * *', pipeline: 'hourly' }], { siteTimeZone: 'Europe/Berlin' }),
    ],
    [
      'a schedule that a half-hour offset leaves alike',
      contextFor(
        [
          { cron: '*/5 * * * *', pipeline: 'poll' },
          { cron: '*/10 * * * *', pipeline: 'often' },
        ],
        { siteTimeZone: 'Asia/Kolkata' },
      ),
    ],
  ])('says nothing for %s', async (_, ctx) => {
    expect(await cronTimeZoneRule.check(ctx)).toEqual([])
  })
})
