import { describe, expect, it } from 'vitest'
import { buildCapabilities } from './admin-capabilities'
import { listLimitsOf } from './admin-schema'

describe('buildCapabilities', () => {
  it('leaves out a pipeline the caller is denied', () => {
    const { global } = buildCapabilities({
      triggers: [{ method: 'DELETE', path: '/users/:id', pipeline: 'deleteUser' }],
      access: { deleteUser: 'denied' },
      verbs: {},
    })
    expect(global.deleteUser).toBeUndefined()
  })

  it('keeps a pipeline whose access is unknown', () => {
    const { global } = buildCapabilities({
      triggers: [{ method: 'POST', path: '/me/password', pipeline: 'changePassword' }],
      access: { changePassword: 'unknown' },
      verbs: {},
    })
    expect(global.changePassword).toEqual({ method: 'POST', path: '/me/password' })
  })

  it('keeps a pipeline whose access is granted', () => {
    const { global } = buildCapabilities({
      triggers: [{ method: 'GET', path: '/users', pipeline: 'listUsers' }],
      access: { listUsers: 'granted' },
      verbs: {},
    })
    expect(global.listUsers).toEqual({ method: 'GET', path: '/users' })
  })

  it('leaves out a pipeline without an HTTP trigger', () => {
    const { global } = buildCapabilities({
      triggers: [],
      access: { cleanupSessions: 'unknown' },
      verbs: {},
    })
    expect(global.cleanupSessions).toBeUndefined()
  })

  it('takes the first HTTP trigger of a pipeline with several', () => {
    const { global } = buildCapabilities({
      triggers: [
        { method: 'GET', path: '/pages/:id', pipeline: 'readPage' },
        { method: 'GET', path: '/site/*path', pipeline: 'readPage' },
      ],
      access: { readPage: 'unknown' },
      verbs: {},
    })
    expect(global.readPage).toEqual({ method: 'GET', path: '/pages/:id' })
  })

  it("never lists a collection's pipeline in the global map, even when it is denied", () => {
    const { global, collections } = buildCapabilities({
      triggers: [{ method: 'DELETE', path: '/pages/:id', pipeline: 'deletePage' }],
      access: { deletePage: 'denied' },
      verbs: { pages: { delete: 'deletePage' } },
    })
    expect(global.deletePage).toBeUndefined()
    expect(collections.pages?.delete).toBeUndefined()
  })

  it("places a claimed pipeline under its collection's verb when present", () => {
    const { global, collections } = buildCapabilities({
      triggers: [{ method: 'PATCH', path: '/pages/:id', pipeline: 'updatePage' }],
      access: { updatePage: 'granted' },
      verbs: { pages: { update: 'updatePage' } },
    })
    expect(global.updatePage).toBeUndefined()
    expect(collections.pages?.update).toEqual({ method: 'PATCH', path: '/pages/:id' })
  })

  it('lists getSettings globally only when the model has no settings type', () => {
    const withoutSettingsType = buildCapabilities({
      triggers: [{ method: 'GET', path: '/settings', pipeline: 'getSettings' }],
      access: { getSettings: 'unknown' },
      verbs: {},
    })
    expect(withoutSettingsType.global.getSettings).toEqual({ method: 'GET', path: '/settings' })

    const withSettingsType = buildCapabilities({
      triggers: [{ method: 'GET', path: '/settings', pipeline: 'getSettings' }],
      access: { getSettings: 'unknown' },
      verbs: { settings: { get: 'getSettings' } },
    })
    expect(withSettingsType.global.getSettings).toBeUndefined()
    expect(withSettingsType.collections.settings?.get).toEqual({ method: 'GET', path: '/settings' })
  })
})

describe('the limit a list route serves', () => {
  const step = (maximum: unknown) => ({
    spec: 'content.list:pages',
    description: { query: { limit: { type: 'integer', maximum } } },
  })

  it("reads the smallest limit maximum a pipeline's steps declare", () => {
    expect(
      listLimitsOf([
        { name: 'listPages', steps: [step(100)] },
        { name: 'listMedia', steps: [step(500), step(250)] },
        { name: 'pageTree', steps: [{ spec: 'site.readTree:pages' }] },
        { name: 'broken', steps: [step('many'), step(0)] },
      ]),
    ).toEqual({ listPages: 100, listMedia: 250 })
  })

  it('puts the maximum on the capability of a collection verb and of a global pipeline', () => {
    const { global, collections } = buildCapabilities({
      triggers: [
        { method: 'GET', path: '/pages', pipeline: 'listPages' },
        { method: 'GET', path: '/media', pipeline: 'listMedia' },
        { method: 'GET', path: '/users', pipeline: 'listUsers' },
      ],
      access: {},
      verbs: { pages: { list: 'listPages' } },
      limits: { listPages: 100, listMedia: 500 },
    })
    expect(collections.pages?.list).toEqual({ method: 'GET', path: '/pages', maxLimit: 100 })
    expect(global.listMedia).toEqual({ method: 'GET', path: '/media', maxLimit: 500 })
    expect(global.listUsers).toEqual({ method: 'GET', path: '/users' })
  })
})
