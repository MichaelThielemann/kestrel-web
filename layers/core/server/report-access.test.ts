import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isOk } from '@michaelthielemann/kestrel'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD = 'correct horse battery'
const ROLES = {
  roles: { admin: ['*'], editor: ['pages.*'] },
  anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
}

function fromTypes(result: unknown): string[] {
  if (!Array.isArray(result)) throw new Error(`expected a list of rows, got ${JSON.stringify(result)}`)
  const types = result.map((row: unknown): unknown =>
    typeof row === 'object' && row !== null ? Reflect.get(row, 'fromType') : undefined,
  )
  return types.filter((type): type is string => typeof type === 'string').sort()
}

describe('the broken-links and broken-references reports list only the collections the caller may manage', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-report-access-')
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

  it('hides the rows of a collection the role has no manage grant for, and shows every row to a role with a wildcard grant', async () => {
    preset = await bootPlaygroundPreset(appRoot, ROLES)
    const { call } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    expect(
      (
        await call('createUser', 'POST /users', {
          headers: admin,
          body: { username: 'editor-one', password: PASSWORD, roles: ['editor'] },
        })
      ).status,
    ).toBe(200)
    const editor = await preset.login('editor-one', PASSWORD)

    const address = 'http://127.0.0.1/gone'
    for (const [pipeline, trigger, slug] of [
      ['createPage', 'POST /pages', 'a-page'],
      ['createBlog', 'POST /blog', 'a-post'],
    ] as const) {
      const created = await call(pipeline, trigger, {
        headers: admin,
        body: { locale: 'de', slug, title: slug, status: 'draft', body: [{ type: 'text', text: address }] },
      })
      expect(created.status, pipeline).toBe(200)
    }
    expect((await call('rebuildLinks', 'POST /admin/links/rebuild', { headers: admin })).status).toBe(200)
    expect((await call('checkLinks', 'POST /links/check')).status).toBe(200)

    const links = await call('brokenLinks', 'GET /admin/links/broken', { headers: admin })
    expect(links.status).toBe(200)
    expect(fromTypes(links.result)).toEqual(['blog', 'pages'])
    const hidden = await call('brokenLinks', 'GET /admin/links/broken', { headers: editor })
    expect(hidden.status).toBe(200)
    expect(fromTypes(hidden.result)).toEqual(['pages'])
  }, 60_000)

  it('filters the broken references the same way', async () => {
    preset = await bootPlaygroundPreset(appRoot, ROLES)
    const { call, kestrel } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    expect(
      (
        await call('createUser', 'POST /users', {
          headers: admin,
          body: { username: 'editor-one', password: PASSWORD, roles: ['editor'] },
        })
      ).status,
    ).toBe(200)
    const editor = await preset.login('editor-one', PASSWORD)
    const persistence = kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')
    for (const fromType of ['pages', 'blog']) {
      const row = {
        fromType,
        fromId: `${fromType}-1`,
        field: 'body',
        locale: '',
        toTarget: 'pages',
        toId: 'missing',
        via: 'ref',
        broken: true,
        checkedAt: 1,
      }
      expect(isOk(await persistence.createOne('references_index', row))).toBe(true)
    }

    const all = await call('brokenReferences', 'GET /admin/references/broken', { headers: admin })
    expect(all.status).toBe(200)
    expect(fromTypes(all.result)).toEqual(['blog', 'pages'])
    const hidden = await call('brokenReferences', 'GET /admin/references/broken', { headers: editor })
    expect(hidden.status).toBe(200)
    expect(fromTypes(hidden.result)).toEqual(['pages'])
  }, 60_000)
})
