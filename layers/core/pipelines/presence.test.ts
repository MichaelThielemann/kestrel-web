import { MAX_PEEK_IDS } from '@michaelthielemann/kestrel-presence-memory'
import { PRESENCE_PEEK_BATCH } from '../app/utils/presence-peek'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkPreset, collectionVerbs, presetModuleConfig } from './index'
import { presenceCollections } from './features/presence'
import type { Feature, PresetOptions } from './index'

const PRESENCE = '@michaelthielemann/kestrel-presence-memory'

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

const collections = {
  pages: { kind: 'multi', fields: { slug: {}, title: {}, body: {}, status: {} } },
  news: { kind: 'multi', fields: { title: {} } },
  footer: { kind: 'single', fields: { text: {} } },
  settings: { kind: 'single', fields: { navigation: {} } },
} as const

function compose(
  features: readonly Feature[],
  modules: PresetOptions['modules'] = [...baseModules, { use: PRESENCE }],
) {
  return checkPreset({ modules, features, collections, unlimitedLogin: true })
}

function stepsOf(result: ReturnType<typeof compose>, name: string): unknown {
  return result.preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
}

function httpTriggers(result: ReturnType<typeof compose>): string[] {
  return result.preset.triggers.flatMap((trigger) =>
    'http' in trigger && trigger.pipeline.includes('Presence') ? [`${trigger.http} ${trigger.pipeline}`] : [],
  )
}

describe('the presence feature', () => {
  it('composes a touch and a leave pipeline per collection with an editor behind sign-in, the role and the write permission', () => {
    const result = compose(['presence'])
    expect(result.problems).toEqual([])
    expect(stepsOf(result, 'touchPagePresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'presence.touch:pages',
    ])
    expect(stepsOf(result, 'leavePagePresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'presence.leave:pages',
    ])
    expect(stepsOf(result, 'touchNewsPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.write',
      'presence.touch:news',
    ])
    expect(stepsOf(result, 'leaveNewsPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.write',
      'presence.leave:news',
    ])
    expect(stepsOf(result, 'touchFooterPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:footer.write',
      'presence.touch:footer',
    ])
    expect(stepsOf(result, 'leaveSettingsPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:settings.write',
      'presence.leave:settings',
    ])
  })

  it('routes the records of a multi collection by their id and a single collection by its name', () => {
    expect(httpTriggers(compose(['presence']))).toEqual([
      'POST /pages/:id/presence touchPagePresence',
      'DELETE /pages/:id/presence leavePagePresence',
      'POST /news/:id/presence touchNewsPresence',
      'DELETE /news/:id/presence leaveNewsPresence',
      'POST /footer/presence touchFooterPresence',
      'DELETE /footer/presence leaveFooterPresence',
      'POST /settings/presence touchSettingsPresence',
      'DELETE /settings/presence leaveSettingsPresence',
    ])
  })

  it('covers the redirects only while their feature is on', () => {
    const models = { ...collections, redirects: { kind: 'single', fields: { rules: {} } } } as const
    expect(presenceCollections(models)).toEqual(['pages', 'news', 'footer', 'settings'])
    expect(presenceCollections({ pages: collections.pages })).toEqual(['pages', 'settings'])
    expect(presenceCollections(models, true)).toEqual(['pages', 'news', 'footer', 'settings', 'redirects'])
  })

  it('ends every presence of the caller in the sign-out pipeline before the session ends', () => {
    expect(stepsOf(compose(['presence']), 'logout')).toEqual([
      'authn.requireUser',
      'presence.leaveAll',
      'authn.logout',
      'events.emit:auth.loggedOut',
      'events.relay',
    ])
  })

  it('composes nothing for presence and leaves sign-out alone when the feature is not listed', () => {
    const result = compose([], baseModules)
    expect(result.problems).toEqual([])
    expect(httpTriggers(result)).toEqual([])
    expect(result.preset.pipelines.filter((pipeline) => pipeline.name.includes('Presence'))).toEqual([])
    expect(stepsOf(result, 'logout')).toEqual([
      'authn.requireUser',
      'authn.logout',
      'events.emit:auth.loggedOut',
      'events.relay',
    ])
  })

  it('warns about the module configured without the feature', () => {
    expect(compose([]).warnings.map((warning) => warning.code)).toContain('preset/module-without-feature')
  })

  it('refuses the feature without its module', () => {
    expect(compose(['presence'], baseModules).problems).toEqual([
      { code: 'preset/feature-requires-module', message: `preset: feature "presence" requires module "${PRESENCE}"` },
    ])
  })

  it("names the presence pipelines among a collection's verbs, so the admin finds them only where they are routed", () => {
    expect(collectionVerbs('pages', collections.pages)).toMatchObject({
      presence: 'touchPagePresence',
      leavePresence: 'leavePagePresence',
    })
    expect(collectionVerbs('footer', collections.footer)).toMatchObject({
      presence: 'touchFooterPresence',
      leavePresence: 'leaveFooterPresence',
    })
    expect(collectionVerbs('settings', collections.settings)).toMatchObject({
      presence: 'touchSettingsPresence',
      leavePresence: 'leaveSettingsPresence',
    })
    expect(collectionVerbs('redirects', { kind: 'single', fields: {} })).toMatchObject({
      presence: 'touchRedirectsPresence',
      leavePresence: 'leaveRedirectsPresence',
    })
  })
})

describe('presetModuleConfig with the presence feature', () => {
  function modulesFor(features: readonly Feature[]): string[] {
    return presetModuleConfig({
      dataDir: '/srv/kestrel/data',
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve('/srv/kestrel/data', 'blobs') },
      },
      model: {
        types: {
          pages: {
            kind: 'multi',
            fields: {
              slug: { type: 'text' },
              title: { type: 'text' },
              body: { type: 'json' },
              status: { type: 'text' },
            },
          },
        },
      },
      features,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    }).map((entry) => entry.use)
  }

  it('adds the presence module only when the feature is listed', () => {
    expect(modulesFor(['presence'])).toContain(PRESENCE)
    expect(modulesFor([])).not.toContain(PRESENCE)
  })
})

const listed = [...baseModules, { use: PRESENCE, config: { peek: true } }]

describe('presence in lists', () => {
  it('routes one read per collection behind sign-in and the write permission, a single document by its own form', () => {
    const result = compose(['presence'], listed)
    expect(result.problems).toEqual([])
    expect(stepsOf(result, 'peekPagePresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'presence.peek:pages',
    ])
    expect(stepsOf(result, 'peekNewsPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.write',
      'presence.peek:news',
    ])
    expect(stepsOf(result, 'peekFooterPresence')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:footer.write',
      'presence.peek:footer?single',
    ])
    expect(httpTriggers(result).filter((trigger) => trigger.startsWith('GET '))).toEqual([
      'GET /admin/pages/presence peekPagePresence',
      'GET /admin/news/presence peekNewsPresence',
      'GET /admin/footer/presence peekFooterPresence',
      'GET /admin/settings/presence peekSettingsPresence',
    ])
    expect(collectionVerbs('pages', collections.pages)).toMatchObject({ peekPresence: 'peekPagePresence' })
    expect(collectionVerbs('settings', collections.settings)).toMatchObject({ peekPresence: 'peekSettingsPresence' })
  })

  it('routes nothing while the module does not allow peeking', () => {
    for (const modules of [
      [...baseModules, { use: PRESENCE }],
      [...baseModules, { use: PRESENCE, config: { peek: false } }],
    ]) {
      const result = compose(['presence'], modules)
      expect(result.preset.pipelines.filter((pipeline) => pipeline.name.startsWith('peek'))).toEqual([])
      expect(httpTriggers(result).filter((trigger) => trigger.startsWith('GET '))).toEqual([])
    }
  })
})

describe('a hand-written module list that allows peeking', () => {
  it('is refused without the presence feature, naming the cause and the fix', () => {
    const result = compose([], [...baseModules, { use: PRESENCE, config: { peek: true } }])
    const problem = result.problems.find((found) => found.code === 'preset/presence-peek-needs-feature')
    expect(problem?.message).toBe(
      `preset: the "${PRESENCE}" entry sets peek: true while the feature "presence" is off, so nothing is routed for it – add "presence" to features, or remove peek from the entry`,
    )
  })

  it('is accepted with it', () => {
    expect(compose(['presence'], [...baseModules, { use: PRESENCE, config: { peek: true } }]).problems).toEqual([])
  })
})

describe('presetModuleConfig with presence in lists', () => {
  function presenceEntry(features: readonly Feature[], presence?: unknown) {
    const options: Record<string, unknown> = {
      dataDir: '/srv/kestrel/data',
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve('/srv/kestrel/data', 'blobs') },
      },
      model: {
        types: {
          pages: {
            kind: 'multi',
            fields: {
              slug: { type: 'text' },
              title: { type: 'text' },
              body: { type: 'json' },
              status: { type: 'text' },
            },
          },
        },
      },
      features,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
      ...(presence === undefined ? {} : { presence }),
    }
    return presetModuleConfig(boundaryCast<Parameters<typeof presetModuleConfig>[0]>(options, 'json')).find(
      (entry) => entry.use === PRESENCE,
    )
  }

  it('allows peeking only when asked to', () => {
    expect(presenceEntry(['presence'])?.config).toEqual({})
    expect(presenceEntry(['presence'], { inLists: false })?.config).toEqual({})
    expect(presenceEntry(['presence'], { inLists: true })?.config).toEqual({ peek: true })
  })

  it('refuses presence in lists without presence, naming the cause and the fix', () => {
    expect(() => presenceEntry([], { inLists: true })).toThrow(
      'presetModuleConfig: presence.inLists needs the feature "presence", which is off; add "presence" to features, or remove presence.inLists',
    )
  })

  it('refuses a value that is no boolean and a key it does not know', () => {
    expect(() => presenceEntry(['presence'], { inLists: 'yes' })).toThrow(
      'presetModuleConfig: presence.inLists must be true or false',
    )
    expect(() => presenceEntry(['presence'], { lists: true })).toThrow(
      'presetModuleConfig: presence has no option "lists"; the one it takes is inLists',
    )
  })
})

describe('the batch a list asks for', () => {
  it('stays far below the bound of the step', () => {
    expect(PRESENCE_PEEK_BATCH * 2).toBeLessThanOrEqual(MAX_PEEK_IDS)
  })
})
