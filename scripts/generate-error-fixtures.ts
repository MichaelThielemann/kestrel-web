import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boot, effectiveModuleConfig, loadModules, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import { createApp, defineEventHandler, toNodeListener, use } from 'h3'
import { blockSchema } from '../layers/core/block-schema.ts'
import { defineFieldTypes, definePreset, presetModuleConfig, type Feature } from '../layers/core/pipelines/index.ts'
import {
  redactingConflictLabels,
  withoutHiddenLabels,
  withoutHiddenPreviewLabels,
} from '../layers/core/server/utils/conflict-labels.ts'
import type { SerializedBlock } from '../layers/core/app/types/kestrel.ts'
import { contentModel, contentTypes } from '../playground/shared/model.ts'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const targetFlagIndex = process.argv.indexOf('--target')
const outDir =
  targetFlagIndex === -1
    ? resolve(repoRoot, 'layers/admin/app/actions/__fixtures__/errors')
    : resolve(process.argv[targetFlagIndex + 1] ?? '')
const generatorCommand = 'pnpm generate:error-fixtures'
const ADMIN_PASSWORD = 'change-me'
const ADMIN_PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const BLOCKS: SerializedBlock[] = [
  {
    name: 'hero',
    fields: {
      heading: { type: 'text', required: true, unique: false },
      lead: { type: 'text', required: false, unique: false },
    },
  },
  { name: 'section', slots: ['items'], fields: { title: { type: 'text', required: false, unique: false } } },
  {
    name: 'cards',
    fields: {
      items: {
        type: 'repeater',
        required: false,
        unique: false,
        options: {
          fields: {
            label: { type: 'text', required: false, unique: false },
            link: { type: 'link', required: false, unique: false },
          },
        },
      },
    },
  },
]

const fieldTypes = defineFieldTypes({
  color: { storage: 'text', schema: { type: 'string', pattern: '^#[0-9a-f]{6}$' }, empty: '#2266cc' },
})

const features: Feature[] = ['references', 'redirects']

const LABEL_LENGTH = 12

const listField = {
  type: 'repeater',
  options: {
    fields: {
      label: { type: 'text', required: true, unique: false },
      picture: { type: 'media', required: false, unique: false, options: { accept: 'image' } },
      steps: {
        type: 'repeater',
        required: false,
        unique: false,
        options: { fields: { title: { type: 'text', required: false, unique: false } } },
      },
    },
  },
}
const lists = { facts: listField, links: listField }
const listsStored = { facts: { type: 'json' }, links: { type: 'json' } } as const
const label = (singular: string) => ({ singular, plural: `${singular}s` })

const types = {
  ...contentTypes,
  pages: { ...contentTypes.pages, fields: { ...contentTypes.pages.fields, ...listsStored } },
  settings: { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, links: listsStored.links } },
  exhibits: { kind: 'multi', fields: { name: { type: 'text', required: true }, ...listsStored } },
  imprint: { kind: 'single', fields: { name: { type: 'text' }, ...listsStored } },
} as const

const collectionsUi = {
  pages: { editor: 'blocks' as const, fieldOverrides: lists },
  blog: { editor: 'blocks' as const },
  settings: { fieldOverrides: { links: listField } },
  exhibits: { label: label('Exhibit'), fieldOverrides: lists },
  imprint: { label: label('Imprint'), fieldOverrides: lists },
}

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'
const CHECKED_LISTS = [
  'pages.facts',
  'pages.links',
  'settings.links',
  'exhibits.facts',
  'exhibits.links',
  'imprint.facts',
  'imprint.links',
]
const text = (maxLength: number) => ({ type: ['string', 'null'], maxLength })
const listSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      label: text(LABEL_LENGTH),
      steps: { type: 'array', items: { type: 'object', properties: { title: text(LABEL_LENGTH) } } },
    },
  },
}

const UNNAMED_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

interface Answer {
  status: number
  body: unknown
}

interface Fixture extends Answer {
  request: { method: string; path: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function withListSchemas(entry: { use: string; config?: unknown }): { use: string; config: unknown } {
  const config: unknown = effectiveModuleConfig(entry)
  const own = isRecord(config) ? config : {}
  return {
    use: entry.use,
    config: {
      ...own,
      schemas: {
        ...(isRecord(own.schemas) ? own.schemas : {}),
        ...Object.fromEntries(CHECKED_LISTS.map((key) => [key, listSchema])),
      },
    },
  }
}

async function serve(kestrel: Kestrel): Promise<{ server: Server; base: string }> {
  const app = createApp()
  use(app, defineEventHandler(redactingConflictLabels(kestrel, createKestrelHandler(kestrel, { mountPath: '/api' }))))
  const server = createServer(toNodeListener(app))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  return { server, base: `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/api` }
}

async function collect(base: string): Promise<Map<string, Fixture>> {
  const ids = new Map<string, string>()
  let token = ''
  const call = async (method: string, path: string, body?: unknown, version?: number): Promise<Fixture> => {
    const headers: Record<string, string> = {
      ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    }
    const response = await fetch(`${base}${path}${version === undefined ? '' : `?expectedUpdatedAt=${version}`}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    return { request: { method, path }, status: response.status, body: text === '' ? null : JSON.parse(text) }
  }
  const create = async (name: string, path: string, body: Record<string, unknown>): Promise<string> => {
    const answer = await call('POST', path, body)
    const id = isRecord(answer.body) ? answer.body.id : undefined
    if (answer.status !== 200 || typeof id !== 'string')
      throw new Error(`creating ${name} answered ${answer.status} ${JSON.stringify(answer.body)}`)
    ids.set(id, `<id:${name}>`)
    return id
  }

  const login = await call('POST', '/login', { username: 'admin', password: ADMIN_PASSWORD })
  token = isRecord(login.body) && typeof login.body.token === 'string' ? login.body.token : ''
  if (token === '') throw new Error(`signing in answered ${login.status}`)

  await create('holder', '/blog', { locale: 'de', slug: 'plan', title: 'Launch plan', status: 'draft' })
  const parent = await create('parent', '/pages', { locale: 'de', slug: 'eltern', title: 'Eltern', status: 'draft' })
  const out = new Map<string, Fixture>()

  out.set(
    'block-schema',
    await call('POST', '/pages', {
      locale: 'de',
      slug: 'bloecke',
      title: 'Blöcke',
      status: 'draft',
      body: [
        { id: 'b1', type: 'hero', props: { heading: true, lead: 'Lead' } },
        { id: 'b2', type: 'hero', props: { heading: 5 } },
        { id: 'b3', type: 'section', props: {}, slots: { items: [{ id: 'b4', type: 'hero', props: { heading: 7 } }] } },
      ],
    }),
  )
  out.set(
    'block-unknown-property',
    await call('POST', '/pages', {
      locale: 'de',
      slug: 'unbekannt',
      title: 'Unbekannt',
      status: 'draft',
      body: [{ id: 'b1', type: 'hero', props: { heading: 'Heading', colour: 'red' } }],
    }),
  )
  out.set(
    'block-row-link',
    await call('POST', '/pages', {
      locale: 'de',
      slug: 'karten',
      title: 'Karten',
      status: 'draft',
      body: [
        { id: 'b1', type: 'cards', props: { items: [{ label: 'Ok', link: { type: 'external', url: 'example' } }] } },
      ],
    }),
  )
  out.set(
    'unknown-field',
    await call('POST', '/pages', { locale: 'de', slug: 'feld', title: 'Feld', status: 'draft', subtitle: 'x' }),
  )
  out.set(
    'navigation-rows',
    await call('PUT', '/settings', {
      locale: 'de',
      title: 'Site',
      navigation: [
        { label: '', link: { type: 'external', url: 'https://example.com' } },
        { label: 'Ok', link: { type: 'internal', collection: 'pages', id: parent } },
        {
          label: 'Children',
          link: { type: 'external', url: 'https://example.com' },
          children: [{ link: { type: 'external', url: 'https://example.com' } }],
        },
      ],
    }),
  )
  out.set(
    'navigation-link',
    await call('PUT', '/settings', {
      locale: 'de',
      title: 'Site',
      navigation: [{ label: 'Ok', link: { type: 'external', url: 'example' } }],
    }),
  )

  const rows = {
    facts: [{ label: 'Ok' }],
    links: [
      { label: 'Ok' },
      { label: 'Longer than allowed' },
      { label: 'Ok', steps: [{ title: 'Ok' }, { title: 'Longer than allowed' }] },
    ],
  }
  const page = { locale: 'de', slug: 'listen', title: 'Listen', status: 'published' }
  out.set('page-rows', await call('POST', '/pages', { ...page, ...rows }))
  out.set('entry-rows', await call('POST', '/exhibits', { name: 'Listen', ...rows }))
  out.set('single-rows', await call('PUT', '/imprint', { name: 'Listen', ...rows }))
  out.set('settings-rows', await call('PUT', '/settings', { locale: 'de', title: 'Site', links: rows.links }))
  const form = new FormData()
  form.append(
    'file',
    new Blob([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])], { type: 'application/pdf' }),
    'plan.pdf',
  )
  const uploaded: unknown = await (
    await fetch(`${base}/media`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
  ).json()
  const file = isRecord(uploaded) && typeof uploaded.id === 'string' ? uploaded.id : ''
  if (file === '') throw new Error(`uploading a file answered ${JSON.stringify(uploaded)}`)
  ids.set(file, '<id:file>')
  out.set(
    'page-row-file',
    await call('POST', '/pages', {
      ...page,
      facts: rows.facts,
      links: [{ label: 'Ok' }, { label: 'Ok', picture: file }],
    }),
  )
  out.set(
    'redirect-rule',
    await call('PUT', '/redirects', {
      rules: [
        { from: '/old', to: '/new' },
        { from: '/admin/x', to: '/new' },
      ],
    }),
  )
  out.set('redirect-schema', await call('PUT', '/redirects', { rules: [{ from: '', to: '/new' }] }))

  const taken = await call('POST', '/pages', { locale: 'de', slug: 'plan', title: 'Plan', status: 'draft' })
  out.set('path-taken', taken)
  out.set('path-taken-hidden', { ...taken, body: withoutHiddenLabels(taken.body, () => false) ?? taken.body })
  out.set('path-locale', await call('POST', '/pages', { locale: 'de', slug: 'en', title: 'En', status: 'draft' }))

  const preview = await call('POST', '/admin/pages/path-preview', { locale: 'de', slug: 'plan' })
  out.set('preview-taken', preview)
  out.set('preview-taken-hidden', {
    ...preview,
    body: withoutHiddenPreviewLabels(preview.body, () => false) ?? preview.body,
  })
  out.set('preview-locale', await call('POST', '/admin/pages/path-preview', { locale: 'de', slug: 'en' }))
  out.set('preview-reserved', await call('POST', '/admin/pages/path-preview', { locale: 'de', slug: 'admin' }))
  out.set(
    'preview-parent-without-slug',
    await call('POST', '/admin/pages/path-preview', { locale: 'en', slug: 'kind', parent }),
  )
  out.set(
    'preview-parent-missing',
    await call('POST', '/admin/pages/path-preview', {
      locale: 'de',
      slug: 'kind',
      parent: '00000000-0000-4000-8000-000000000000',
    }),
  )
  const child = await create('child', '/pages', {
    locale: 'de',
    slug: 'kind',
    title: 'Kind',
    status: 'published',
    parent,
  })
  const stored = await call('GET', `/admin/pages/${child}`)
  const version = isRecord(stored.body) && typeof stored.body.updatedAt === 'number' ? stored.body.updatedAt : 0
  out.set(
    'path-parent-without-slug',
    await call(
      'PATCH',
      `/pages/${child}`,
      { locale: 'en', slug: 'child', title: 'Child', status: 'published' },
      version,
    ),
  )

  return new Map([...out].map(([name, fixture]) => [name, normalized(fixture, ids)]))
}

function normalized(fixture: Fixture, ids: Map<string, string>): Fixture {
  const walk = (value: unknown, key?: string): unknown => {
    if (key === 'runId' && typeof value === 'string') return '<runId>'
    if (typeof value === 'string')
      return [...ids].reduce((text, [id, name]) => text.split(id).join(name), value).replace(UNNAMED_ID, '<id>')
    if (Array.isArray(value)) return value.map((entry) => walk(entry))
    if (isRecord(value))
      return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, walk(entry, name)]))
    return value
  }
  const path = walk(fixture.request.path)
  return {
    request: { method: fixture.request.method, path: typeof path === 'string' ? path : fixture.request.path },
    status: fixture.status,
    body: walk(fixture.body),
  }
}

async function main(): Promise<void> {
  const workDir = mkdtempSync(join(tmpdir(), 'kestrel-error-fixtures-'))
  let kestrel: Kestrel | undefined
  let server: Server | undefined
  try {
    const bodySchemaPath = join(workDir, 'pages.body.json')
    writeFileSync(bodySchemaPath, JSON.stringify(blockSchema(BLOCKS)))
    process.env.KESTREL_BLOCK_SCHEMA = bodySchemaPath
    process.env.KESTREL_APP_ROOT = workDir
    const dataDir = join(workDir, 'data')
    mkdirSync(dataDir, { recursive: true })

    const derived = presetModuleConfig({
      dataDir,
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: join(dataDir, 'blobs') } },
      model: { ...contentModel, types },
      features,
      collectionsUi,
      fieldTypes,
      robots: { policy: 'disallow' },
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
      pipelines: { unlimitedLogin: true },
    })
    const modules = derived.map((entry) => (entry.use === VALIDATE_JSONSCHEMA_MODULE ? withListSchemas(entry) : entry))
    const preset = definePreset({
      modules,
      features,
      collections: types,
      collectionsUi,
      fieldTypes,
      unlimitedLogin: true,
    })
    const config = { modules, triggers: preset.triggers, http: null }
    kestrel = await boot({
      config,
      modules: await loadModules(repoRoot, config),
      pipelines: preset.pipelines,
      logger: silentLogger,
    })
    await kestrel.start()
    const served = await serve(kestrel)
    server = served.server
    const fixtures = await collect(served.base)

    const files = new Map(
      [...fixtures].map(([name, fixture]) => [`${name}.json`, `${JSON.stringify(fixture, null, 2)}\n`]),
    )
    if (process.argv.includes('--check')) {
      const present = (() => {
        try {
          return readdirSync(outDir).filter((file) => file.endsWith('.json'))
        } catch {
          return []
        }
      })()
      const stale = [...files]
        .filter(([file, content]) => {
          try {
            return readFileSync(join(outDir, file), 'utf8') !== content
          } catch {
            return true
          }
        })
        .map(([file]) => file)
      const extra = present.filter((file) => !files.has(file))
      if (stale.length > 0 || extra.length > 0) {
        process.stderr.write(
          `${[...stale, ...extra].map((file) => join(outDir, file)).join(', ')} ${stale.length + extra.length === 1 ? 'is' : 'are'} stale — run \`${generatorCommand}\`.\n`,
        )
        process.exitCode = 1
      }
      return
    }
    mkdirSync(outDir, { recursive: true })
    for (const file of readdirSync(outDir)) if (file.endsWith('.json') && !files.has(file)) rmSync(join(outDir, file))
    for (const [file, content] of files) writeFileSync(join(outDir, file), content)
    process.stderr.write(`wrote ${files.size} fixtures to ${outDir}\n`)
  } finally {
    server?.close()
    await kestrel?.stop()
    rmSync(workDir, { recursive: true, force: true })
  }
}

await main()
