import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { parseAllowlist } from './utils/ip-allowlist'
import { probeAnswer, type ProbeDetailsAccess } from './utils/probe-details'
import { tempDir } from '../../../test-setup/temp-dir.ts'

describe('a signed-in account without a role may only sign out and read who it is', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-roleless-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('answers 403 on the admin schema, media listings and other signed-in routes, 200 on me and logout, and public reads like anonymous', async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: { admin: ['*'], editor: ['pages.*', 'blog.*', 'media.*'] },
      anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
    })
    const { call } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    expect(
      (
        await call('createUser', 'POST /users', {
          headers: admin,
          body: { username: 'nobody', password: 'correct horse battery', roles: [] },
        })
      ).status,
    ).toBe(200)
    const headers = await preset.login('nobody', 'correct horse battery')

    for (const [pipeline, trigger] of [
      ['adminSchemaModel', 'GET /admin/schema'],
      ['listMediaFolders', 'GET /media/folders'],
      ['listMedia', 'GET /media'],
      ['changePassword', 'POST /me/password'],
      ['listAllPages', 'GET /admin/pages'],
      ['probeDetails', 'GET /ready'],
    ] as const) {
      const run = await call(pipeline, trigger, {
        headers,
        ...(pipeline === 'changePassword'
          ? { body: { currentPassword: 'correct horse battery', newPassword: 'another passphrase' } }
          : {}),
      })
      expect(run.status, pipeline).toBe(403)
    }
    expect((await call('me', 'GET /me', { headers })).status).toBe(200)

    const asRoleless = await call('getSettings', 'GET /settings', { headers })
    const asAnonymous = await call('getSettings', 'GET /settings')
    expect(asRoleless.status).toBe(200)
    expect(asRoleless.result).toEqual(asAnonymous.result)

    expect((await call('logout', 'POST /logout', { headers })).status).toBe(200)
  }, 60_000)

  it('gets a probe answer without its details under probeDetails admin, while an admin gets them', async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: { admin: ['*'], editor: ['pages.*', 'blog.*', 'media.*'] },
      anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
    })
    const { call, kestrel } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    expect(
      (
        await call('createUser', 'POST /users', {
          headers: admin,
          body: { username: 'nobody', password: 'correct horse battery', roles: [] },
        })
      ).status,
    ).toBe(200)
    const roleless = await preset.login('nobody', 'correct horse battery')
    const access: ProbeDetailsAccess = {
      details: 'admin',
      admin: parseAllowlist('127.0.0.1'),
      resolve: (req) => ({ ip: req.socket?.remoteAddress, missingHeader: false }),
      kestrel: () => Promise.resolve(kestrel),
    }
    const degraded = { ready: false, state: 'degraded', error: 'persistence/sqlite: rollback failed', code: 'degraded' }
    const answer = (headers: Record<string, string>) =>
      probeAnswer(
        boundaryCast<Parameters<typeof probeAnswer>[0]>(
          { node: { req: { headers, socket: { remoteAddress: '127.0.0.1' } } } },
          'host',
        ),
        degraded,
        'ready',
        access,
      )

    expect(await answer(roleless)).toEqual({ ready: false, code: 'degraded' })
    expect(await answer({})).toEqual({ ready: false, code: 'degraded' })
    expect(await answer(admin)).toEqual(degraded)
  }, 60_000)

  it('keeps the library for a role that grants media.read, and tells the admin who may browse it', async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: { admin: ['*'], author: ['pages.*', 'blog.*', 'media.read', 'media.write'], reader: ['pages.read'] },
      anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
    })
    const { call } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    for (const [username, roles] of [
      ['author-one', ['author']],
      ['reader-one', ['reader']],
    ] as const) {
      expect(
        (
          await call('createUser', 'POST /users', {
            headers: admin,
            body: { username, password: 'correct horse battery', roles: [...roles] },
          })
        ).status,
      ).toBe(200)
    }
    const author = await preset.login('author-one', 'correct horse battery')
    expect((await call('listMedia', 'GET /media', { headers: author })).status).toBe(200)
    expect((await call('listMediaFolders', 'GET /media/folders', { headers: author })).status).toBe(200)
    const reader = await preset.login('reader-one', 'correct horse battery')
    expect((await call('listMediaFolders', 'GET /media/folders', { headers: reader })).status).toBe(403)
    const access = (headers: Record<string, string>) =>
      call('adminSchemaModel', 'GET /admin/schema', { headers }).then(
        (run) => boundaryCast<{ pipelineAccess: Record<string, string> }>(run.result, 'host').pipelineAccess,
      )
    expect((await access(author)).listMediaFolders).toBe('granted')
    expect((await access(reader)).listMediaFolders).toBe('denied')
  }, 60_000)
})
