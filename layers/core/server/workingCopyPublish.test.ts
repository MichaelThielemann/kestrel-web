import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { boot, defineConfig, type Kestrel } from '@michaelthielemann/kestrel'
import insights from '@michaelthielemann/kestrel-insights'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature } from '#kestrel/pipelines'
import { layerBootInput } from './utils/boot-input'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const quiet = { step: () => {}, info: () => {}, warn: () => {}, error: () => {} }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function withPlayground(features: Feature[], work: (kestrel: Kestrel) => Promise<void>): Promise<void> {
  const { contentModel, contentTypes } = await import('../../../playground/shared/model')
  const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
  const { default: fieldTypes } = await import('../../../playground/shared/field-types')
  const root = tempDir('kestrel-web-working-copy-')
  process.env.KESTREL_APP_ROOT = root
  process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
    new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
  )
  try {
    const modules = presetModuleConfig({
      dataDir: root,
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(root, 'blobs') } },
      model: contentModel,
      features,
      collectionsUi,
      fieldTypes,
      revisions: { workingCopy: true },
      ...(features.includes('replication') ? { replication: { siteId: 'test' } } : {}),
      ...(features.includes('audit') ? { audit: { retentionDays: 90 } } : {}),
      roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
      bootstrap: {
        username: 'admin',
        passwordHash:
          'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
      },
    })
    const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes })
    const config = defineConfig({ modules, triggers: preset.triggers, http: null })
    const booted = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })
    const kestrel = await boot({
      ...layerBootInput({
        config: { ...config, http: null },
        modules: booted,
        pipelines: preset.pipelines,
        bundledSchemas: { mode: 'none', schemas: {} },
      }),
      logger: quiet,
    })
    try {
      await kestrel.start()
      await work(kestrel)
    } finally {
      await kestrel.stop()
    }
  } finally {
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(root, { recursive: true, force: true })
  }
}

describe.each([
  ['without a workflow', ['revisions'] as Feature[]],
  ['with a workflow', ['revisions', 'workflow'] as Feature[]],
])('a working copy %s, after its page was taken offline and published from the list', (_name, extra) => {
  it('is still there and applies over the changed page', async () => {
    const { features } = await import('../../../playground/shared/model')
    await withPlayground([...new Set([...features, ...extra])], async (kestrel) => {
      const login = await kestrel.run('login', {
        trigger: { kind: 'http', name: 'POST /login' },
        body: { username: 'admin', password: 'change-me' },
      })
      const headers = { authorization: `Bearer ${isRecord(login.result) ? String(login.result.token) : ''}` }
      let id = ''
      const run = async (pipeline: string, body: Record<string, unknown> = {}, query: Record<string, string> = {}) => {
        const answer = await kestrel.run(pipeline, {
          trigger: { kind: 'http', name: pipeline },
          headers,
          params: { id },
          query: { locale: 'de', ...query },
          body,
        })
        return { status: answer.status, result: isRecord(answer.result) ? answer.result : null }
      }
      const version = async (pipeline = 'readAnyPage') => String((await run(pipeline)).result?.updatedAt)
      const listStatus = async (status: 'draft' | 'published') => {
        const expected = { expectedUpdatedAt: await version() }
        if (!extra.includes('workflow')) return (await run('updatePage', { locale: 'de', status }, expected)).status
        return (await run(status === 'published' ? 'transitionPagePublish' : 'transitionPageUnpublish', {}, expected))
          .status
      }

      const created = await run('createPage', {
        locale: 'de',
        slug: 'preise',
        title: 'Published',
        status: 'draft',
        body: [],
      })
      id = String(created.result?.id)
      expect(await listStatus('published')).toBe(200)
      const saved = await run(
        'savePageWorkingCopy',
        { locale: 'de', slug: 'preise', title: 'In the copy', body: [] },
        { expectedUpdatedAt: await version() },
      )
      expect(saved.status).toBe(200)

      expect(await listStatus('draft')).toBe(200)
      expect(await listStatus('published')).toBe(200)

      expect((await run('pageWorkingCopy')).result).toMatchObject({ snapshot: { title: 'In the copy' } })
      const stale = await run('applyPageWorkingCopy', {}, { expectedUpdatedAt: await version('pageWorkingCopy') })
      expect(stale.status).toBe(409)
      const snapshot = (await run('pageWorkingCopy')).result?.snapshot
      const rebased = await run(
        'savePageWorkingCopy',
        { ...(isRecord(snapshot) ? snapshot : {}), locale: 'de' },
        { expectedUpdatedAt: await version('pageWorkingCopy'), rebaseOnto: await version() },
      )
      expect(rebased.status).toBe(200)
      expect(
        (await run('applyPageWorkingCopy', {}, { expectedUpdatedAt: await version('pageWorkingCopy') })).status,
      ).toBe(200)
      expect((await run('readAnyPage')).result).toMatchObject({ title: 'In the copy', status: 'published' })

      expect(
        (
          await run(
            'savePageWorkingCopy',
            { locale: 'de', slug: 'preise', title: 'Left behind', body: [] },
            { expectedUpdatedAt: await version() },
          )
        ).status,
      ).toBe(200)
      expect(await listStatus('draft')).toBe(200)
      const unnamed = await run(
        'updatePage',
        { locale: 'de', title: 'Saved beside the copy' },
        { expectedUpdatedAt: await version() },
      )
      expect(unnamed.result).toMatchObject({ title: 'Saved beside the copy', _workingCopy: true })
      expect((await run('pageWorkingCopy')).result).toMatchObject({ snapshot: { title: 'Left behind' } })
    })
  }, 30000)
})

describe('the working copy of a deleted page', () => {
  async function saveAndDelete(kestrel: Kestrel) {
    const login = await kestrel.run('login', {
      trigger: { kind: 'http', name: 'POST /login' },
      body: { username: 'admin', password: 'change-me' },
    })
    const headers = { authorization: `Bearer ${isRecord(login.result) ? String(login.result.token) : ''}` }
    let id = ''
    const run = async (
      pipeline: string,
      body: Record<string, unknown> = {},
      query: Record<string, string> = {},
      entry = '',
    ) => {
      const answer = await kestrel.run(pipeline, {
        trigger: { kind: 'http', name: pipeline },
        headers,
        params: { id, entry },
        query: { locale: 'de', ...query },
        body,
      })
      return { status: answer.status, result: isRecord(answer.result) ? answer.result : {} }
    }
    const created = await run('createPage', {
      locale: 'de',
      slug: 'preise',
      title: 'Published',
      status: 'draft',
      body: [],
    })
    id = String(created.result.id)
    const published = await run(
      'updatePage',
      { locale: 'de', status: 'published' },
      { expectedUpdatedAt: String(created.result.updatedAt) },
    )
    expect(
      (
        await run(
          'savePageWorkingCopy',
          { locale: 'de', slug: 'preise', title: 'In the copy', body: [] },
          { expectedUpdatedAt: String(published.result.updatedAt) },
        )
      ).status,
    ).toBe(200)
    expect((await run('listPagesWorkingCopies')).result.total).toBe(1)
    expect((await run('deletePage')).status).toBe(200)
    return { run }
  }

  it('comes back with the page from the trash', async () => {
    const { features } = await import('../../../playground/shared/model')
    await withPlayground([...features], async (kestrel) => {
      const { run } = await saveAndDelete(kestrel)
      const trash = (await run('listPagesTrash')).result.items
      const entry = Array.isArray(trash) && isRecord(trash[0]) ? String(trash[0].id) : ''
      expect((await run('restorePageFromTrash', {}, { confirmed: 'true' }, entry)).status).toBe(200)
      expect((await run('pageWorkingCopy')).result).toMatchObject({ snapshot: { title: 'In the copy' } })
    })
  }, 30000)

  it('goes with the page where no trash keeps it', async () => {
    const { features } = await import('../../../playground/shared/model')
    await withPlayground(
      features.filter((feature) => feature !== 'trash'),
      async (kestrel) => {
        const { run } = await saveAndDelete(kestrel)
        expect((await run('listPagesWorkingCopies')).result.total).toBe(0)
      },
    )
  }, 30000)
})
