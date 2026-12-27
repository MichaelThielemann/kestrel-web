import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { CollectionModel, Feature, PresetStep } from '#kestrel/pipelines'
import { blockSchema } from '../block-schema'
import fieldTypes from '../../../playground/shared/field-types'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import { versioned } from './__fixtures__/versioned'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=',
  'base64',
)

interface Refusal {
  reason: string
  step: string
  type: string
  id?: string
  collection?: string
  consent?: string
}

interface Variant {
  name: string
  guarded: boolean
  trash: boolean
}

const variants: Variant[] = [
  { name: "with the preset's pipelines", guarded: true, trash: false },
  { name: 'with the reference guard overridden away', guarded: false, trash: false },
  { name: 'with a delete that keeps the entry in the trash', guarded: true, trash: true },
  { name: 'with the trash and the reference guard overridden away', guarded: false, trash: true },
]

const authors: CollectionModel = { kind: 'multi', fields: { name: { type: 'text', required: true } } }
const types: Record<string, CollectionModel> = { ...contentTypes, authors }
const blocks = [
  {
    name: 'teaser',
    fields: {
      page: {
        type: 'relation' as const,
        required: false,
        unique: false,
        relation: { collection: 'pages', many: false },
      },
      post: {
        type: 'relation' as const,
        required: false,
        unique: false,
        relation: { collection: 'blog', many: false },
      },
      writer: {
        type: 'relation' as const,
        required: false,
        unique: false,
        relation: { collection: 'authors', many: false },
      },
    },
  },
]

function composed(variant: Variant, modules: ReturnType<typeof presetModuleConfig>, features: Feature[]) {
  const options = { modules, features, collections: types, fieldTypes }
  const shipped = definePreset(options)
  if (variant.guarded) return shipped
  const overrides: Record<string, PresetStep[]> = {}
  const dropGuards: Record<string, Record<string, PresetStep>> = {}
  for (const [name, collection] of [
    ['deletePage', 'pages'],
    ['deleteBlog', 'blog'],
    ['deleteAuthors', 'authors'],
  ] as const) {
    const definition = shipped.pipelines.find((pipeline) => pipeline.name === name)
    if (definition === undefined) throw new Error(`no pipeline ${name}`)
    overrides[name] = boundaryCast<PresetStep[]>(
      definition.steps.map((entry) =>
        typeof entry === 'string' || !('atomic' in entry)
          ? entry
          : { atomic: entry.atomic.filter((step) => step !== `references.guard:${collection}`) },
      ),
      'host',
    )
    dropGuards[name] = { [`references.guard:${collection}`]: `authz.require:${collection}.delete` }
  }
  return definePreset({ ...options, overrides, dropGuards })
}

describe.each(variants)('what the referrer answer refuses, $name', (variant) => {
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

  const create = async (collection: 'pages' | 'blog', extra: Record<string, unknown> = {}): Promise<string> => {
    slugs += 1
    return String(
      (
        await saved('POST', `/${collection}`, {
          locale: 'de',
          slug: `entry-${slugs}`,
          title: `Entry ${slugs}`,
          status: 'draft',
          ...extra,
        })
      ).id,
    )
  }
  const author = async (): Promise<string> =>
    String((await saved('POST', '/authors', { locale: 'de', name: 'A. Writer' })).id)
  const teaser = (props: Record<string, string>) => [{ type: 'teaser', props }]
  const assign = async (menu: string[], blog: string | null): Promise<string> =>
    String(
      (
        await saved('PUT', '/settings', {
          locale: 'de',
          title: 'Site',
          navigation: menu.map((id) => ({ label: 'Item', link: { type: 'internal', collection: 'pages', id } })),
          mounts: { blog },
        })
      ).id,
    )

  async function upload(trailing = 0): Promise<string> {
    const form = new FormData()
    form.append(
      'file',
      new Blob([new Uint8Array([...JPEG, ...new Array<number>(trailing).fill(0)])], { type: 'image/jpeg' }),
      `upload-${trailing}.jpg`,
    )
    const response = await fetch(`${base}/media`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    })
    expect(response.status).toBe(200)
    return String(boundaryCast<{ id: string }>(await response.json(), 'json').id)
  }

  async function verdict(collection: string, id: string, agree = false): Promise<Refusal[]> {
    const single = boundaryCast<{ referrers: unknown[]; refusals?: Refusal[] }>(
      await saved('GET', `/admin/references/to/${collection}/${id}`),
      'json',
    )
    const many = boundaryCast<{ referrers: Record<string, unknown[]>; refusals?: Record<string, Refusal[]> }>(
      await saved('GET', `/admin/references/to/${collection}?ids=${id}`),
      'json',
    )
    expect(many.referrers[id]).toEqual(single.referrers)
    expect(many.refusals?.[id]).toEqual(single.refusals)
    expect(single.refusals).toBeDefined()
    const refusals = single.refusals ?? []
    const deletion = await request('DELETE', `/${collection}/${id}`)
    expect(
      refusals.length === 0,
      `refusals ${JSON.stringify(refusals)}, DELETE ${deletion.status}: ${JSON.stringify(deletion.json)}`,
    ).toBe(deletion.status === 200)
    if (deletion.status !== 200) {
      expect(deletion.status).toBe(409)
      const answer = boundaryCast<{ total?: Record<string, number>; losingAddress?: Record<string, number> }>(
        await saved('GET', `/admin/references/to/${collection}?ids=${id}`),
        'json',
      )
      const counts: Record<string, number> = {
        breakReferences: answer.total?.[id] ?? 0,
        breakAddresses: answer.losingAddress?.[id] ?? 0,
      }
      const agreed = `/${collection}/${id}?${new URLSearchParams(Object.entries(counts).map(([name, count]) => [name, String(count)])).toString()}`
      if (refusals.some(({ consent = '' }) => (counts[consent] ?? 0) > 0))
        expect((await request('DELETE', agreed.replace(/=\d+/g, '=0'))).status).toBe(409)
      if (agree) await saved('DELETE', agreed)
    }
    return refusals
  }
  const reasons = (refusals: Refusal[]): string[] => refusals.map((refusal) => refusal.reason).sort()

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-refusals-')
    const schemaFile = join(appRoot, 'pages.body.json')
    writeFileSync(schemaFile, JSON.stringify(blockSchema(blocks)))
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = schemaFile
    const features: Feature[] = variant.trash ? ['references', 'trash'] : ['references']
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types },
      features,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const preset = composed(variant, modules, features)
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
    await assign([], null)
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('wires the guard into the delete exactly as the variant says', () => {
    const steps = pipelineSteps(
      kestrel
        ?.describe()
        .pipelines.find((pipeline) => pipeline.name === 'deletePage')
        ?.steps.map((step) => step.spec) ?? [],
    )
    expect(steps.includes('references.guard:pages')).toBe(variant.guarded)
    expect(steps.includes('content.trash:pages')).toBe(variant.trash)
  })

  it('refuses nothing for a page nothing holds on to', async () => {
    expect(await verdict('pages', await create('pages'))).toEqual([])
  })

  it('names a page only the navigation links while the delete runs the guard', async () => {
    const target = await create('pages')
    const settings = await assign([target], null)
    expect(await verdict('pages', target, true)).toEqual(
      variant.guarded
        ? [
            {
              consent: 'breakReferences',
              reason: 'reference',
              step: 'references.guard:pages',
              type: 'settings',
              id: settings,
            },
          ]
        : [],
    )
    await assign([], null)
  })

  it('names a child page', async () => {
    const parent = await create('pages')
    const child = await create('pages', { parent })
    const refusals = await verdict('pages', parent, true)
    expect(reasons(refusals)).toEqual(variant.guarded ? ['child', 'reference'] : ['child'])
    expect(refusals.find((refusal) => refusal.reason === 'child')).toMatchObject({ type: 'pages', id: child })
  })

  it('names a mounted collection, also when the navigation links the page too', async () => {
    const alone = await create('pages')
    await assign([], alone)
    const refusals = await verdict('pages', alone, true)
    expect(reasons(refusals)).toEqual(variant.guarded ? ['mount', 'reference'] : ['mount'])
    expect(refusals.find((refusal) => refusal.reason === 'mount')).toMatchObject({
      type: 'settings',
      collection: 'blog',
    })
    await assign([], null)
    const linked = await create('pages')
    await assign([linked], linked)
    expect(reasons(await verdict('pages', linked))).toEqual(variant.guarded ? ['mount', 'reference'] : ['mount'])
    await assign([], null)
  })

  it('does not count a page referring to itself', async () => {
    const target = await create('pages')
    await saved('PATCH', `/pages/${target}`, { locale: 'de', body: teaser({ page: target }) })
    expect(await verdict('pages', target)).toEqual([])
  })

  it('names the referrer of a routed collection entry and of one that is not routed', async () => {
    const post = await create('blog')
    const writer = await author()
    const holder = await create('pages', { body: teaser({ post, writer }) })
    const expected = (step: string) =>
      variant.guarded ? [{ consent: 'breakReferences', reason: 'reference', step, type: 'pages', id: holder }] : []
    expect(await verdict('blog', post)).toEqual(expected('references.guard:blog'))
    expect(await verdict('authors', writer)).toEqual(expected('references.guard:authors'))
  })

  it('names the page that holds a file, and nothing for an unused file', async () => {
    const used = await upload()
    const holder = await create('pages', { shareImage: used })
    expect(await verdict('media', used, true)).toEqual([
      { consent: 'breakReferences', reason: 'reference', step: 'references.guard:media', type: 'pages', id: holder },
    ])
    expect(await verdict('media', await upload(1))).toEqual([])
  })
})

describe("the preset's referrer pipelines", () => {
  const options = () => {
    const features: Feature[] = ['references']
    const modules = presetModuleConfig({
      dataDir: tmpdir(),
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: join(tmpdir(), 'blobs') } },
      model: { ...contentModel, types },
      features,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    return { modules, features, collections: types, fieldTypes }
  }
  it('speak for the delete pipeline of their collection, with the path refusals for routed ones only', () => {
    const preset = definePreset(options())
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'pageReferrers')?.steps.slice(-4)).toEqual([
      'references.referrers:pages?deletedBy=deletePage',
      'site.refusals:pages?deletedBy=deletePage',
      'content.translationRefusals:pages?deletedBy=deletePageTranslation',
      'site.translationRefusals:pages?deletedBy=deletePageTranslation',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'blogReferrersMany')?.steps.slice(-2)).toEqual([
      'references.referrersMany:blog?deletedBy=deleteBlog',
      'site.refusals:blog?deletedBy=deleteBlog',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'authorsReferrers')?.steps.at(-1)).toBe(
      'references.referrers:authors?deletedBy=deleteAuthors',
    )
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'mediaReferrersMany')?.steps.at(-1)).toBe(
      'references.referrersMany:media?deletedBy=deleteMedia',
    )
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'mediaReferrers')?.steps.at(-1)).toBe(
      'references.referrers:media?deletedBy=deleteMedia',
    )
  })

  it('name no delete pipeline when the delete route has none', () => {
    const preset = definePreset({ ...options(), exclude: ['deletePage', 'deleteMedia'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'pageReferrers')?.steps.slice(-3)).toEqual([
      'references.referrers:pages',
      'content.translationRefusals:pages?deletedBy=deletePageTranslation',
      'site.translationRefusals:pages?deletedBy=deletePageTranslation',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'mediaReferrersMany')?.steps.at(-1)).toBe(
      'references.referrersMany:media',
    )
  })

  it('leave an override of a referrer pipeline as written', () => {
    const own: PresetStep[] = ['authn.requireUser', 'authz.require:pages.manage', 'references.referrers:pages']
    const preset = definePreset({ ...options(), overrides: { pageReferrers: own } })
    expect(
      preset.pipelines
        .find((pipeline) => pipeline.name === 'pageReferrers')
        ?.steps.filter((step) => step !== 'authz.requireRole'),
    ).toEqual(own)
  })
})
