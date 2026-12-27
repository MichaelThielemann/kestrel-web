import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { CollectionModel, Feature } from '#kestrel/pipelines'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { versioned } from './__fixtures__/versioned'
import { ADMIN_PASSWORD_HASH } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

interface Refusal {
  reason: string
  type: string
  locale: string
  id?: string
  count?: number
  ids?: string[]
}
interface Answer {
  translation?: { locale: string; refusals: Refusal[] }
}

const variants = [
  { name: 'without a workflow', workflow: false, perLocale: true },
  { name: 'without a workflow and one status for all locales', workflow: false, perLocale: false },
  { name: 'with a workflow per locale', workflow: true, perLocale: true },
  { name: 'with a workflow that is not per locale', workflow: true, perLocale: false },
]

describe.each(variants)('what the referrer answer says about removing one translation, $name', (variant) => {
  let appRoot = ''
  let kestrel: Kestrel | undefined
  let base = ''
  let token = ''
  let slugs = 0

  async function request(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const target = await versioned(method, path, (read) => request('GET', read))
    const response = await fetch(`${base}${target}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    return { status: response.status, json: text === '' ? {} : JSON.parse(text) }
  }

  async function saved(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    const answer = await request(method, path, body)
    expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.json)}`).toBe(200)
    return boundaryCast<Record<string, unknown>>(answer.json, 'json')
  }

  const create = async (extra: Record<string, unknown> = {}): Promise<string> => {
    slugs += 1
    return String(
      (
        await saved('POST', '/pages', {
          locale: 'de',
          slug: `entry-${slugs}`,
          title: `Entry ${slugs}`,
          status: 'draft',
          body: [],
          ...extra,
        })
      ).id,
    )
  }

  const translate = async (id: string): Promise<void> => {
    slugs += 1
    await saved('PATCH', `/pages/${id}?locale=en`, {
      locale: 'en',
      slug: `entry-${slugs}`,
      title: `Entry ${slugs}`,
      ...(variant.perLocale ? { status: 'draft' } : {}),
      body: [],
    })
  }

  async function publish(id: string, locale: string): Promise<void> {
    if (!variant.workflow) {
      await saved('PATCH', `/pages/${id}?locale=${locale}`, { locale, status: 'published' })
      return
    }
    const read = await saved('GET', `/admin/pages/${id}?locale=${locale}`)
    await saved(
      'POST',
      `/admin/pages/${id}/transitions/publish?locale=${locale}&expectedUpdatedAt=${String(read.updatedAt)}`,
      {},
    )
  }

  async function verdict(id: string, locale: string): Promise<Refusal[]> {
    const answer = boundaryCast<Answer>(await saved('GET', `/admin/references/to/pages/${id}?locale=${locale}`), 'json')
    expect(answer.translation?.locale).toBe(locale)
    const refusals = answer.translation?.refusals ?? []
    const deletion = await request('DELETE', `/pages/${id}/translations/${locale}`)
    expect(
      refusals.length === 0,
      `refusals ${JSON.stringify(refusals)}, DELETE ${deletion.status}: ${JSON.stringify(deletion.json)}`,
    ).toBe(deletion.status === 200)
    if (deletion.status !== 200) {
      const { details } = boundaryCast<{ details: { reason?: string; fields?: { reason: string }[] } }>(
        deletion.json,
        'json',
      )
      expect(refusals.map((refusal) => refusal.reason)).toContain(details.reason ?? details.fields?.[0]?.reason)
    }
    return refusals
  }
  const reasons = (refusals: Refusal[]): string[] => refusals.map((refusal) => refusal.reason).sort()

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-translation-refusals-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    const types: Record<string, CollectionModel> = {
      ...contentTypes,
      pages: {
        ...contentTypes.pages,
        fields: {
          ...contentTypes.pages.fields,
          status: { type: 'enum', options: ['draft', 'published'], required: true, localized: variant.perLocale },
        },
      },
    }
    const features: Feature[] = variant.workflow ? ['references', 'workflow'] : ['references']
    const collectionsUi = {
      pages: {
        label: { singular: 'Page', plural: 'Pages' },
        ...(variant.workflow ? { workflow: { field: 'status', live: 'published', draft: 'draft' } } : {}),
      },
    }
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types },
      features,
      collectionsUi,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
    })
    const preset = definePreset({ modules, features, collections: types, collectionsUi, fieldTypes })
    const config = defineConfig({ modules, triggers: preset.triggers, http: { port: 0, host: '127.0.0.1' } })
    kestrel = await boot({
      config,
      modules: presetModules(config.modules),
      pipelines: preset.pipelines,
      logger: silentLogger,
      validateOutput: true,
    })
    const started = await kestrel.start()
    base = `http://127.0.0.1:${started.http?.port ?? 0}`
    token = String((await saved('POST', '/login', { username: 'admin', password: 'change-me' })).token)
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('says that the only translation cannot be removed', async () => {
    expect(reasons(await verdict(await create(), 'de'))).toEqual(['lastTranslation'])
  })

  it('refuses nothing for one of two draft translations', async () => {
    const id = await create()
    await translate(id)
    expect(await verdict(id, 'en')).toEqual([])
  })

  it('speaks for a published translation as the delete does', async () => {
    const id = await create()
    await translate(id)
    await publish(id, 'en')
    expect(reasons(await verdict(id, 'en'))).toEqual(variant.workflow && variant.perLocale ? ['live'] : [])
  })

  it('names a default-locale translation that would stay published without a slug', async () => {
    const id = await create()
    await translate(id)
    await publish(id, 'de')
    if (variant.perLocale) await publish(id, 'en')
    const refusals = await verdict(id, 'de')
    expect(reasons(refusals)).toEqual(variant.perLocale ? (variant.workflow ? ['live'] : []) : ['ownSlugMissing'])
  })

  it('names the published pages below that would lose their address', async () => {
    const parent = await create()
    await translate(parent)
    await publish(parent, 'en')
    const child = await create({ parent })
    await translate(child)
    await publish(child, 'en')
    const refusals = await verdict(parent, 'en')
    const below = refusals.find((refusal) => refusal.reason === 'publishedBelowLosePath')
    expect(below).toMatchObject({ type: 'pages', locale: 'en', count: 1, ids: [child] })
  })

  it('says nothing about a translation when no language is asked for', async () => {
    const answer = boundaryCast<Answer>(await saved('GET', `/admin/references/to/pages/${await create()}`), 'json')
    expect(answer.translation).toBeUndefined()
  })
})

describe('a preset without the delete of the whole entry', () => {
  it('still says what removing one translation would be refused for', () => {
    const features: Feature[] = ['references']
    const modules = presetModuleConfig({
      dataDir: tmpdir(),
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(tmpdir(), 'blobs') },
      },
      model: contentModel,
      features,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
    })
    const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes, exclude: ['deletePage'] })
    const steps = preset.pipelines.find((pipeline) => pipeline.name === 'pageReferrers')?.steps
    expect(steps?.slice(-3)).toEqual([
      'references.referrers:pages',
      'content.translationRefusals:pages?deletedBy=deletePageTranslation',
      'site.translationRefusals:pages?deletedBy=deletePageTranslation',
    ])
  })
})
