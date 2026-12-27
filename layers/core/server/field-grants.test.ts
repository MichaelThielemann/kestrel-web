import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { fieldAccessOf } from './utils/field-access'

type Values = Record<string, unknown>
type Input = Parameters<BootedPreset['call']>[2]

const ENTRY = [
  'id',
  'createdAt',
  'updatedAt',
  '_translations',
  '_locales',
  '_corrected',
  '_incomplete',
  '_unoffered',
  '_undeclared',
  '_replaced',
  '_events',
  'restore',
]
const FIELDS = {
  pages: [...ENTRY, '_paths', '_workingCopy', '_appliedCopy', 'redirect', 'route', 'slug', 'title', 'body', 'status'],
  blog: [...ENTRY, '_paths', '_appliedCopy', 'slug', 'title', 'status'],
  team: [...ENTRY, '_appliedCopy', 'name', 'status'],
  departments: [...ENTRY, 'name'],
  settings: ['id', 'updatedAt', '_translations', '_locales', '_corrected', '_events', 'title'],
  redirects: ['id', 'updatedAt', '_corrected', '_events', 'rules'],
  media: ['id', 'filename', 'contentType', 'folder', 'updatedAt'],
  users: ['id', 'username'],
}
const NAMELESS = { team: [...ENTRY, '_appliedCopy', 'role', 'status'] }
const ROLES = {
  roles: { admin: ['*'], editor: ['*'], helper: ['*'] },
  anonymous: ['media.read'],
  anonymousFields: { media: ['id', 'path', 'contentType'] },
  fields: { editor: FIELDS, helper: NAMELESS },
}
const HIDDEN = { seo: { title: 'Hidden title' }, accent: '#112233' }
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const png = (filename: string) => ({ field: 'file', filename, contentType: 'image/png', data: PNG })

describe('an account that sees the entries of every collection only in part', () => {
  const dir = tempDir('kestrel-web-field-grants-')
  let preset: BootedPreset
  const headers = { admin: {}, editor: {}, helper: {} }

  const run = (who: keyof typeof headers, pipeline: string, input: Input = {}) =>
    preset.call(pipeline, pipeline, { headers: headers[who], ...input, query: { locale: 'de', ...input?.query } })
  const done = async (who: keyof typeof headers, pipeline: string, input: Input = {}): Promise<Values> => {
    const answer = await run(who, pipeline, input)
    expect(answer.status, `${pipeline}: ${answer.error ?? ''}`).toBe(200)
    if (who === 'editor')
      expect(JSON.stringify(answer.result), pipeline).not.toMatch(/Hidden|#112233|"seo"|"accent"|"bytes"/)
    return boundaryCast<Values>(answer.result, 'host')
  }
  const refused = async (pipeline: string, input: Input, who: keyof typeof headers = 'editor') => {
    const answer = await run(who, pipeline, input)
    const details = boundaryCast<Values & { fields?: { field: string }[] }>(answer.details ?? {}, 'host')
    return { status: answer.status, reason: details.reason, fields: details.fields?.map(({ field }) => field) }
  }
  const stored = (id: string) => done('admin', 'readAnyPage', { params: { id } })
  const createPage = async (body: Values = {}) =>
    String(
      (
        await done('admin', 'createPage', {
          body: {
            locale: 'de',
            slug: `page-${Math.random().toString(36).slice(2)}`,
            title: 'Tides',
            status: 'draft',
            ...HIDDEN,
            ...body,
          },
        })
      ).id,
    )
  const version = async (id: string) => ({ expectedUpdatedAt: String((await stored(id)).updatedAt) })

  beforeAll(async () => {
    process.env.KESTREL_APP_ROOT = dir
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    preset = await bootPlaygroundPreset(dir, ROLES, {
      features: ['eventsQueue', 'transfer', 'workflow'],
      migrations: { migrations: [] },
      workingCopy: true,
      logger: silentLogger,
    })
    headers.admin = await preset.login('admin', ADMIN_PASSWORD)
    await done('admin', 'createUser', { body: { username: 'edda', password: 'long-enough-phrase', roles: ['editor'] } })
    headers.editor = await preset.login('edda', 'long-enough-phrase')
    await done('admin', 'createUser', {
      body: { username: 'hanne', password: 'long-enough-phrase', roles: ['helper'] },
    })
    headers.helper = await preset.login('hanne', 'long-enough-phrase')
  }, 120_000)

  afterAll(async () => {
    await preset?.kestrel.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(dir, { recursive: true, force: true })
  })

  it('reaches no pipeline of the preset without the steps that hold its field grant, but the reports that can repeat a value', () => {
    const findings = preset.kestrel.warnings.filter(
      ({ check, note }) => (check === 'restricted-read' || check === 'restricted-write') && note !== true,
    )
    expect(findings.map(({ message }) => /pipeline "([^"]+)"/.exec(message)?.[1] ?? message).sort()).toEqual([
      'brokenLinks',
      'eventsDead',
      'insightsStats',
    ])
  })

  it('saves, copies and restores an entry without changing what it does not see', async () => {
    const id = await createPage()
    const params = { id }
    expect(
      await done('editor', 'updatePage', {
        params,
        query: await version(id),
        body: { locale: 'de', slug: 'changed', title: 'Changed' },
      }),
    ).toMatchObject({ title: 'Changed' })
    expect(await stored(id)).toMatchObject({ title: 'Changed', ...HIDDEN })
    expect(
      await refused('updatePage', {
        params,
        query: await version(id),
        body: { locale: 'de', title: 'Again', accent: null },
      }),
    ).toEqual({ status: 400, reason: 'kept-field', fields: ['accent'] })

    const versions = await done('editor', 'pageRevisions', { params })
    const first = boundaryCast<Values[]>(versions.items, 'host').at(-1)
    const restored = await done('editor', 'restorePageRevision', {
      params: { id, revisionId: String(first?.id) },
      query: await version(id),
    })
    expect(restored).toMatchObject({ title: 'Tides', restore: { notice: { code: 'kept-fields' } } })
    expect(await stored(id)).toMatchObject({ title: 'Tides', ...HIDDEN })
  })

  it('applies a working copy whole and is told so', async () => {
    const id = await createPage()
    const params = { id }
    await done('admin', 'transitionPagePublish', { params, query: await version(id) })
    const copy = await done('editor', 'savePageWorkingCopy', {
      params,
      query: await version(id),
      body: { locale: 'de', title: 'In the copy' },
    })
    expect(await done('editor', 'pageWorkingCopy', { params })).toMatchObject({
      snapshot: { title: 'In the copy' },
      notice: { code: 'withheld-fields' },
    })
    expect(
      await done('editor', 'applyPageWorkingCopy', { params, query: { expectedUpdatedAt: String(copy.updatedAt) } }),
    ).toMatchObject({ title: 'In the copy', _appliedCopy: { notice: { code: 'applied-fields' } } })
    expect(await stored(id)).toMatchObject({ title: 'In the copy', ...HIDDEN })
  })

  it('runs a transition and brings an entry back from the trash whole', async () => {
    const id = await createPage()
    const params = { id }
    expect(await done('editor', 'transitionPagePublish', { params, query: await version(id) })).toMatchObject({
      status: 'published',
    })
    await done('editor', 'deletePage', { params })
    const { items } = await done('editor', 'listPagesTrash')
    const entry = boundaryCast<Values[]>(items, 'host').find((row) => row.documentId === id)
    const back = await done('editor', 'restorePageFromTrash', {
      params: { entry: String(entry?.id) },
      query: { confirmed: 'true' },
    })
    expect(back).toMatchObject({ title: 'Tides' })
    expect(await stored(id)).toMatchObject(HIDDEN)
  })

  it('reads single collections, lists, media items and accounts without the rest, and changes none of it', async () => {
    await done('admin', 'setSettings', {
      query: { expectedUpdatedAt: '0' },
      body: { locale: 'de', title: 'Harbour', description: 'Hidden description', mounts: { blog: null } },
    })
    const settings = await done('editor', 'getAnySettings')
    expect(Object.keys(settings)).not.toContain('description')
    expect(
      await done('editor', 'setSettings', {
        query: { expectedUpdatedAt: String(settings.updatedAt) },
        body: { locale: 'de', title: 'Port' },
      }),
    ).toMatchObject({ title: 'Port' })
    expect(await done('admin', 'getAnySettings')).toMatchObject({ title: 'Port', description: 'Hidden description' })

    for (const list of ['listAllPages', 'listPagesWorkingCopies', 'pageTree'])
      await done('editor', list, list === 'pageTree' ? {} : { query: { limit: '10' } })

    const item = await done('admin', 'uploadMedia', { files: [png('a.png')] })
    const params = { id: String(item.id) }
    const described = await done('admin', 'updateMedia', {
      params,
      query: { expectedUpdatedAt: String(item.updatedAt) },
      body: { locale: 'de', alt: 'Hidden alt' },
    })
    expect(
      Object.keys(
        await done('editor', 'updateMedia', {
          params,
          query: { expectedUpdatedAt: String(described.updatedAt) },
          body: { locale: 'de', filename: 'b.png' },
        }),
      ).sort(),
    ).toEqual(['contentType', 'filename', 'folder', 'id', 'path', 'updatedAt'])
    expect(
      await refused('updateMedia', {
        params,
        query: { expectedUpdatedAt: String(described.updatedAt) },
        body: { locale: 'de', alt: 'Mine' },
      }),
    ).toEqual({ status: 400, reason: 'kept-field', fields: ['alt'] })
    expect(Object.keys(await done('editor', 'uploadMedia', { files: [png('c.png')] })).sort()).toEqual([
      'contentType',
      'filename',
      'folder',
      'id',
      'path',
      'updatedAt',
    ])

    const users: unknown = await done('editor', 'listUsers')
    expect(boundaryCast<Values[]>(users, 'host').map((user) => Object.keys(user).sort())).toEqual([
      ['id', 'username'],
      ['id', 'username'],
      ['id', 'username'],
    ])
  })

  it('creates no entry whose required field the account does not see, and says so without its name', async () => {
    const access = fieldAccessOf(
      [{ use: '@michaelthielemann/kestrel-authz-roles', config: ROLES }],
      await run('helper', 'me'),
    )
    expect([access('team'), access('pages')]).toEqual([NAMELESS.team, 'all'])
    const input = { body: { locale: 'de', role: 'Translator', status: 'draft' } }
    expect(await refused('createTeam', input, 'helper')).toEqual({
      status: 400,
      reason: 'kept-required',
      fields: undefined,
    })
    expect((await run('helper', 'createTeam', input)).error).not.toMatch(/\bname\b/)
  })
})
