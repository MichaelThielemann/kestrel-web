import { versionIn } from './__fixtures__/versioned'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD = 'correct horse battery'
const ROLES = {
  roles: {
    admin: ['*'],
    writer: ['pages.read', 'pages.write', 'pages.manage'],
    remover: ['pages.read', 'pages.write', 'pages.manage', 'pages.delete'],
  },
  anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
}

describe('removing a translation needs the delete permission of its collection', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-translation-delete-')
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

  async function signIn(
    booted: BootedPreset,
    admin: Record<string, string>,
    username: string,
    role: string,
  ): Promise<Record<string, string>> {
    expect(
      (
        await booted.call('createUser', 'POST /users', {
          headers: admin,
          body: { username, password: PASSWORD, roles: [role] },
        })
      ).status,
    ).toBe(200)
    return booted.login(username, PASSWORD)
  }

  it('refuses a role with pages.write alone with 403 and keeps the translation, and removes it for a role with pages.delete', async () => {
    const booted = await bootPlaygroundPreset(appRoot, ROLES)
    preset = booted
    const admin = await booted.login('admin', ADMIN_PASSWORD)
    const writer = await signIn(booted, admin, 'writer', 'writer')
    const remover = await signIn(booted, admin, 'remover', 'remover')

    const created = await booted.call('createPage', 'POST /pages', {
      headers: writer,
      body: { locale: 'de', slug: 'zwei-sprachen', title: 'Zwei Sprachen', status: 'draft', body: [] },
    })
    expect(created.status).toBe(200)
    const id = boundaryCast<{ id: string }>(created.result, 'host').id
    const translated = await booted.call('updatePage', 'PATCH /pages/:id', {
      headers: writer,
      params: { id },
      query: {
        locale: 'en',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers: writer,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
      body: { locale: 'en', slug: 'two-languages', title: 'Two languages', status: 'draft', body: [] },
    })
    expect(translated.status).toBe(200)

    const trigger = 'DELETE /pages/:id/translations/:locale'
    const refused = await booted.call('deletePageTranslation', trigger, {
      headers: writer,
      params: { id, locale: 'en' },
      query: {
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers: writer,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(refused.status).toBe(403)
    const kept = await booted.call('readAnyPage', 'GET /admin/pages/:id', {
      headers: writer,
      params: { id },
      query: { locale: 'en' },
    })
    expect(boundaryCast<{ _translations?: Record<string, boolean> }>(kept.result, 'host')._translations).toMatchObject({
      de: true,
      en: true,
    })

    const removed = await booted.call('deletePageTranslation', trigger, {
      headers: remover,
      params: { id, locale: 'en' },
      query: {
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers: remover,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(removed.status).toBe(200)
    const after = await booted.call('readAnyPage', 'GET /admin/pages/:id', {
      headers: remover,
      params: { id },
      query: { locale: 'de' },
    })
    expect(boundaryCast<{ _translations?: Record<string, boolean> }>(after.result, 'host')._translations?.en).not.toBe(
      true,
    )
  }, 60_000)
})
