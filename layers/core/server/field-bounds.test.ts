import { rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, toNodeListener } from 'h3'
import { boot, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { defineConfig } from '@michaelthielemann/kestrel/defineConfig'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import insights from '@michaelthielemann/kestrel-insights'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { blockSchema } from '../block-schema'
import { shippedFieldBounds } from '../field-bounds'
import type { SerializedBlock, SerializedField } from '../app/types/kestrel'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { servedInput } from './__fixtures__/served-input'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})

const blocks: SerializedBlock[] = [
  {
    name: 'gallery',
    fields: {
      images: field('media', { options: { multiple: true, max: 2 } }),
      caption: field('text', { options: { maxLength: 6 } }),
      poster: field('media', { options: { accept: 'image' } }),
      rows: field('repeater', { options: { max: 1, fields: { label: field('text', { options: { maxLength: 3 } }) } } }),
    },
  },
]

function objectField(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

interface Running {
  kestrel: Kestrel
  server: Server
  base: string
  token: string
}

async function startRunning(appRoot: string, limited: boolean): Promise<Running> {
  const schemaFile = join(appRoot, 'pages.body.json')
  writeFileSync(
    schemaFile,
    JSON.stringify(
      blockSchema(
        limited
          ? blocks
          : blocks.map((block) => ({
              ...block,
              fields: Object.fromEntries(Object.entries(block.fields).map(([name, def]) => [name, field(def.type)])),
            })),
      ),
    ),
  )
  process.env.KESTREL_APP_ROOT = appRoot
  process.env.KESTREL_DATA_DIR = join(appRoot, 'data')
  process.env.KESTREL_BLOCK_SCHEMA = schemaFile
  const { contentModel, features, homeSlug, prefixPrimary } = await import('../../../playground/shared/model')
  const { default: playgroundUi } = await import('../../../playground/shared/collections-ui')
  const { default: fieldTypes } = await import('../../../playground/shared/field-types')
  const pages = contentModel.types.pages
  const settings = contentModel.types.settings
  const types = {
    ...contentModel.types,
    pages: {
      ...pages,
      fields: {
        ...pages.fields,
        score: { type: 'number' as const },
        tags: { type: 'json' as const },
        gallery: { type: 'json' as const },
        rating: { type: 'number' as const },
        price: { type: 'number' as const },
        steps: { type: 'json' as const },
      },
    },
    settings: { ...settings, fields: { ...settings.fields, links: { type: 'json' as const } } },
  }
  const ui = playgroundUi.pages
  const steps = {
    type: 'repeater',
    options: {
      min: 2,
      fields: {
        label: field('text', { options: { minLength: 2, maxLength: 5 } }),
        size: field('number', { options: { max: 3 } }),
        parts: field('repeater', { options: { max: 1, fields: { note: field('text') } } }),
      },
    },
  }
  const bounds = limited
    ? {
        title: { options: { minLength: 2, maxLength: 8 } },
        score: { options: { min: 1, max: 10 } },
        price: { options: { decimals: 2 } },
        steps,
        tags: { type: 'repeater', options: { max: 2, fields: {} } },
        gallery: { type: 'media', options: { multiple: true, accept: 'image' } },
      }
    : {
        tags: { type: 'repeater', options: { fields: {} } },
        gallery: { type: 'media', options: { multiple: true, accept: 'image' } },
      }
  const { navigation } = playgroundUi.settings?.fieldOverrides ?? {}
  const collectionsUi = {
    ...playgroundUi,
    pages: { ...ui, fieldOverrides: { ...ui?.fieldOverrides, ...bounds } },
    settings: {
      ...playgroundUi.settings,
      fieldOverrides: {
        ...playgroundUi.settings?.fieldOverrides,
        ...(limited ? { navigation: { ...navigation, options: { ...navigation?.options, max: 2 } } } : {}),
        links: { type: 'repeater', options: limited ? { max: 1, fields: {} } : { fields: {} } },
      },
    },
  }
  const model = { ...contentModel, types }
  const dataDir = resolve(appRoot, 'data')
  const modules = presetModuleConfig({
    dataDir,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(dataDir, 'blobs') } },
    model,
    features,
    replication: { siteId: 'test-site' },
    collectionsUi,
    homeSlug,
    prefixPrimary,
    fieldTypes,
    roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
    bootstrap: {
      username: 'admin',
      passwordHash:
        'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
    },
  })
  const preset = definePreset({ modules, features, collections: types, collectionsUi, fieldTypes })
  const config = defineConfig({ modules, triggers: preset.triggers, http: null })
  const kestrel = await boot(
    servedInput(
      {
        config,
        modules: presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights }),
        pipelines: preset.pipelines,
        logger: silentLogger,
      },
      shippedFieldBounds(types, collectionsUi),
    ),
  )
  await kestrel.start()
  const app = createApp()
  app.use(createKestrelHandler(kestrel, { mountPath: '/api' }))
  const server = createServer(toNodeListener(app))
  await new Promise<void>((resolveListening) => server.listen(0, '127.0.0.1', resolveListening))
  const address = server.address()
  const base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'change-me' }),
  })
  return { kestrel, server, base, token: String(objectField(await login.json(), 'token')) }
}

async function stopRunning(running: Running | undefined): Promise<void> {
  if (running === undefined) return
  await new Promise<void>((resolveClosed) => {
    running.server.closeAllConnections()
    running.server.close(() => resolveClosed())
  })
  await running.kestrel.stop()
  delete process.env.KESTREL_APP_ROOT
  delete process.env.KESTREL_DATA_DIR
  delete process.env.KESTREL_BLOCK_SCHEMA
}

async function callOn(
  running: Running | undefined,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${running?.token}`,
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
  }
  const response = await fetch(`${running?.base}/api${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, json: text === '' ? undefined : JSON.parse(text) }
}

function refusal(result: { json: unknown }): string {
  return String(objectField(result.json, 'error'))
}

function problemsOf(result: { json: unknown }): string[] {
  const problems = objectField(objectField(result.json, 'details'), 'problems')
  return Array.isArray(problems)
    ? problems.map(
        (problem: unknown) => `${String(objectField(problem, 'path'))} ${String(objectField(problem, 'message'))}`,
      )
    : []
}

describe('the preset serves the bounds and media types the fields declare to the server', () => {
  let appRoot = ''
  let running: Running | undefined

  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    return callOn(running, method, path, body)
  }

  async function upload(name: string, type: string, bytes: Uint8Array): Promise<string> {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), name)
    const response = await fetch(`${running?.base}/api/media`, {
      method: 'POST',
      headers: { authorization: `Bearer ${running?.token}` },
      body: form,
    })
    const json: unknown = await response.json()
    expect(response.status, JSON.stringify(json)).toBe(200)
    return String(objectField(json, 'id'))
  }

  let counter = 0
  function create(extra: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
    counter += 1
    return call('POST', '/pages', {
      locale: 'de',
      slug: `page-${counter}`,
      title: `Page ${counter}`,
      status: 'draft',
      body: [],
      ...extra,
    })
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-field-bounds-')
    running = await startRunning(appRoot, true)
  }, 60_000)

  afterAll(async () => {
    await stopRunning(running)
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('saves a page within its bounds', async () => {
    const saved = await create({ title: 'Short', score: 5, tags: [{}, {}] })
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
  })

  it('refuses a title above maxLength and names the field', async () => {
    const refused = await create({ title: 'A title past the limit' })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.title')
  })

  it('refuses a number outside its range and names the field', async () => {
    for (const score of [0, 11]) {
      const refused = await create({ score })
      expect(refused.status, String(score)).toBe(400)
      expect(refusal(refused)).toContain('pages.score')
    }
  })

  it('refuses a title below minLength and takes an empty one where the field is optional', async () => {
    const refused = await create({ title: 'A' })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.title: / must NOT have fewer than 2 characters')
  })

  it('refuses a fraction in a number without decimal places and more places than declared, and stores neither rounded', async () => {
    const fraction = await create({ rating: 1.5 })
    expect(fraction.status).toBe(400)
    expect(refusal(fraction)).toContain('pages.rating')
    const places = await create({ price: 9.999 })
    expect(places.status).toBe(400)
    expect(refusal(places)).toContain('pages.price: / must have at most 2 decimal places')
    const saved = await create({ price: 9.95, rating: 3 })
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
  })

  it('refuses fewer rows than min and takes an empty list', async () => {
    const refused = await create({ steps: [{ label: 'one' }] })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.steps: / must NOT have fewer than 2 items')
    for (const steps of [[], null, [{ label: 'one' }, {}]])
      expect((await create({ steps })).status, JSON.stringify(steps)).toBe(200)
  })

  it('judges a row of a collection field as in a block and names the place', async () => {
    const ok = { label: 'one', size: 3, parts: [{ note: 'n' }] }
    for (const [row, place] of [
      [{ label: 'too long' }, '/1/label must NOT have more than 5 characters'],
      [{ label: 'a' }, '/1/label must NOT have fewer than 2 characters'],
      [{ size: 1.5 }, '/1/size must be integer'],
      [{ size: 4 }, '/1/size must be <= 3'],
      [{ parts: [{}, {}] }, '/1/parts must NOT have more than 1 items'],
      [{ parts: [{ note: 5 }] }, '/1/parts/0/note must be string'],
      [{ other: 1 }, '/1 unexpected property "other"'],
    ] as const) {
      const refused = await create({ steps: [ok, row] })
      expect(refused.status, place).toBe(400)
      expect(refusal(refused)).toContain('pages.steps')
      expect(problemsOf(refused)).toContain(place)
    }
  })

  it('holds the navigation to the bound the site declares, beside the schema the layer ships', async () => {
    const entry = { label: 'Home', link: { type: 'external', url: '/home' } }
    const save = async (navigation: unknown) => {
      const version = Number(objectField((await call('GET', '/settings?locale=de')).json, 'updatedAt') ?? 0)
      return call('PUT', `/settings?expectedUpdatedAt=${version}`, {
        locale: 'de',
        title: 'Site',
        mounts: {},
        navigation,
      })
    }
    const saved = await save([entry, entry])
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
    const above = await save([entry, entry, entry])
    expect(above.status).toBe(400)
    expect(refusal(above)).toContain('settings.navigation: / must NOT have more than 2 items')
    const shape = await save([{ label: 'Home' }])
    expect(shape.status).toBe(400)
    expect(refusal(shape)).toContain('settings.navigation')
  })

  it('refuses a list above max and names the field', async () => {
    const refused = await create({ tags: [{}, {}, {}] })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.tags')
  })

  it('refuses a block above its bounds and a file of another type in a field that accepts images, and names the field', async () => {
    const file = await upload('notes.pdf', 'application/pdf', new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]))
    const props = (extra: Record<string, unknown>) => [{ type: 'gallery', props: extra }]
    const tooMany = await create({ body: props({ images: [file, file, file] }) })
    expect(tooMany.status).toBe(400)
    expect(refusal(tooMany)).toContain('pages.body')
    expect(refusal(tooMany)).toContain('items')
    const tooLong = await create({ body: props({ caption: 'far too long' }) })
    expect(tooLong.status).toBe(400)
    expect(refusal(tooLong)).toContain('characters')
    const rows = await create({ body: props({ rows: [{}, {}] }) })
    expect(rows.status).toBe(400)
    const wrongType = await create({ body: props({ poster: file }) })
    expect(wrongType.status).toBe(400)
    expect(objectField(wrongType.json, 'code')).toBe('MEDIA_TYPE_NOT_ACCEPTED')
    expect(refusal(wrongType)).toContain('poster')
  })

  it('refuses a file of another type in a collection list of images and names the field', async () => {
    const pdf = await upload('list.pdf', 'application/pdf', new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]))
    const image = await upload('list.png', 'image/png', PNG)
    const refused = await create({ gallery: [image, pdf] })
    expect(refused.status).toBe(400)
    expect(objectField(refused.json, 'code')).toBe('MEDIA_TYPE_NOT_ACCEPTED')
    expect(refusal(refused)).toContain('gallery')
    expect((await create({ gallery: [image] })).status).toBe(200)
  })

  it('refuses a file of another type in a collection image field and takes an image', async () => {
    const pdf = await upload('plan.pdf', 'application/pdf', new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]))
    const image = await upload('dot.png', 'image/png', PNG)
    const refused = await create({ shareImage: pdf })
    expect(refused.status).toBe(400)
    expect(objectField(refused.json, 'code')).toBe('MEDIA_TYPE_NOT_ACCEPTED')
    expect(refusal(refused)).toContain('shareImage')
    const saved = await create({
      shareImage: image,
      body: [{ type: 'gallery', props: { poster: image, images: [image, image] } }],
    })
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
  })
})

describe('content stored above a bound stays readable, and a write is refused only when it carries the field', () => {
  let appRoot = ''
  let running: Running | undefined
  let pageId = ''
  let updatedAt = 0
  const overGallery = (count: number) => [
    { type: 'gallery', props: { rows: Array.from({ length: count }, () => ({})) } },
  ]

  const call = (method: string, path: string, body?: unknown) => callOn(running, method, path, body)

  async function stored(): Promise<void> {
    const page = await call('GET', `/admin/pages/${pageId}?locale=de`)
    expect(page.status, JSON.stringify(page.json)).toBe(200)
    updatedAt = Number(objectField(page.json, 'updatedAt'))
  }

  async function patch(body: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
    await stored()
    return call('PATCH', `/pages/${pageId}?expectedUpdatedAt=${updatedAt}`, { locale: 'de', ...body })
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-field-bounds-stored-')
    const open = await startRunning(appRoot, false)
    const created = await callOn(open, 'POST', '/pages', {
      locale: 'de',
      slug: 'stored',
      title: 'A long stored title',
      status: 'published',
      body: overGallery(3),
      tags: [{}, {}, {}],
    })
    expect(created.status, JSON.stringify(created.json)).toBe(200)
    pageId = String(objectField(created.json, 'id'))
    const links = await callOn(open, 'PUT', '/settings?expectedUpdatedAt=0', {
      locale: 'de',
      title: 'Site',
      mounts: {},
      links: [{}, {}],
    })
    expect(links.status, JSON.stringify(links.json)).toBe(200)
    await stopRunning(open)
    running = await startRunning(appRoot, true)
  }, 90_000)

  afterAll(async () => {
    await stopRunning(running)
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('serves the stored entry although it is above the bounds', async () => {
    const page = await call('GET', `/admin/pages/${pageId}?locale=de`)
    expect(page.status).toBe(200)
    expect(objectField(page.json, 'tags')).toHaveLength(3)
  })

  it('saves a new title within its bound while the untouched list stays above its maximum', async () => {
    const saved = await patch({ title: 'Fresh' })
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
    const page = await call('GET', `/admin/pages/${pageId}?locale=de`)
    expect(objectField(page.json, 'tags')).toHaveLength(3)
  })

  it('takes the status change of an entry whose lists are above their maximum', async () => {
    const saved = await patch({ status: 'draft' })
    expect(saved.status, JSON.stringify(saved.json)).toBe(200)
    expect(objectField((await call('GET', `/admin/pages/${pageId}?locale=de`)).json, 'status')).toBe('draft')
  })

  it('refuses a write that carries the list above its maximum, also when it is unchanged', async () => {
    const refused = await patch({ tags: [{}, {}, {}] })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.tags')
  })

  it('refuses a write that carries the block field with a prop above its maximum', async () => {
    const refused = await patch({ body: overGallery(3) })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('pages.body')
  })

  it('refuses the write of a single document that carries a list above its maximum', async () => {
    const version = Number(objectField((await call('GET', '/settings?locale=de')).json, 'updatedAt'))
    const refused = await call('PUT', `/settings?expectedUpdatedAt=${version}`, {
      locale: 'de',
      title: 'Site again',
      mounts: {},
      links: [{}, {}],
    })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toContain('settings.links')
  })
})
