import { describe, expect, it } from 'vitest'
import { definePreset } from './index'
import { idleSessionEnabled } from './idle-session'

type ModuleList = Parameters<typeof definePreset>[0]['modules']

function modulesWith(authn: ModuleList[number]): ModuleList {
  return [
    authn,
    { use: '@michaelthielemann/kestrel-authz-roles' },
    { use: '@michaelthielemann/kestrel-ratelimit-memory' },
    { use: '@michaelthielemann/kestrel-content-default' },
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
    { use: '@michaelthielemann/kestrel-media-default' },
    { use: '@michaelthielemann/kestrel-events-inmemory' },
    { use: '@michaelthielemann/kestrel-events-direct' },
  ]
}

const AUTHN = '@michaelthielemann/kestrel-authn-multi'

describe('sessionTimes', () => {
  it('is composed and routed at GET /me/session, behind the role check, when authn-multi has an idle limit', () => {
    const preset = definePreset({
      modules: modulesWith({ use: AUTHN, config: { idleTimeoutSeconds: 900 } }),
      features: [],
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'sessionTimes')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authn.loadSession',
    ])
    expect(preset.triggers).toContainEqual({ http: 'GET /me/session', pipeline: 'sessionTimes' })
  })

  it('is neither composed nor routed without an idle limit', () => {
    const preset = definePreset({
      modules: modulesWith({ use: AUTHN, config: { sessionTtlSeconds: 3600 } }),
      features: [],
    })
    expect(preset.pipelines.some((pipeline) => pipeline.name === 'sessionTimes')).toBe(false)
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'sessionTimes')).toBe(false)
  })

  it('reads only a number as an idle limit', () => {
    expect(idleSessionEnabled([{ use: AUTHN, config: { idleTimeoutSeconds: 900 } }])).toBe(true)
    expect(idleSessionEnabled([{ use: AUTHN, config: { idleTimeoutSeconds: '900' } }])).toBe(false)
    expect(idleSessionEnabled([{ use: AUTHN }])).toBe(false)
    expect(idleSessionEnabled(undefined)).toBe(false)
  })
})
