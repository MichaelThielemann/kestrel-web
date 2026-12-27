import { rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp, toNodeListener } from 'h3'
import { silentLogger } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import type { SerializedBlock, SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { FieldTypes } from '../field-types'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])

type Json = Record<string, unknown>
interface Answer {
  status: number
  json: Json
}
interface Running {
  preset: BootedPreset
  server: Server
  base: string
  token: string
}

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})

const blocks = (limited: boolean): SerializedBlock[] => [
  {
    name: 'gallery',
    fields: {
      images: field('media', { options: { multiple: true, ...(limited ? { max: 2 } : {}) } }),
      poster: field('media', limited ? { options: { accept: 'image' } } : {}),
      caption: field('text', limited ? { options: { maxLength: 6 } } : {}),
      text: field('richtext'),
      rows: field('repeater', {
        options: {
          ...(limited ? { max: 1 } : {}),
          fields: { label: field('text', limited ? { options: { maxLength: 3 } } : {}) },
        },
      }),
    },
  },
  {
    name: 'contact',
    fields: {
      mail: field('text'),
      code: field('text', limited ? { options: { maxLength: 6 } } : {}),
      intro: field('richtext'),
    },
  },
  ...(limited ? [] : [{ name: 'retired', fields: {} }]),
]

const BLOCK_RULES: Readonly<Record<string, unknown[]>> = {
  mail: ['email'],
  code: [{ pattern: '^[A-Z]{2}[0-9]{4}$' }],
  intro: ['noEmptyContent'],
}

function withRules(schema: object): string {
  const rules = (key: string, value: unknown): unknown => {
    if (BLOCK_RULES[key] === undefined || !isJson(value) || !Array.isArray(value.anyOf)) return value
    return {
      ...value,
      anyOf: value.anyOf.map((part: unknown) =>
        isJson(part) && part.type === 'string' ? { ...part, 'x-kestrel-rules': BLOCK_RULES[key] } : part,
      ),
    }
  }
  return JSON.stringify(schema, rules)
}

const ruled = (limited: boolean, rules: unknown[]): FieldTypes[string] => ({
  storage: 'text',
  schema: { type: 'string', maxLength: 40, ...(limited ? { 'x-kestrel-rules': rules } : {}) },
})
const fieldTypes = (limited: boolean): FieldTypes => ({
  mail: ruled(limited, ['email']),
  note: ruled(limited, ['noEmptyContent']),
  code: ruled(limited, [{ pattern: '^[A-Z]{2}[0-9]{4}$' }]),
})

const pageFields: BootOptions['pageFields'] = {
  score: { type: 'number' },
  tags: { type: 'json' },
  teaser: { type: 'text', localized: true },
  mail: { type: 'mail' },
  note: { type: 'note', localized: true },
  code: { type: 'code' },
}
const rows = (limited: boolean): Record<string, SerializedField> => ({
  label: field('text', limited ? { options: { maxLength: 3 } } : {}),
  size: field('number', limited ? {} : { options: { integer: false } }),
})
const LIMITED: BootOptions['pageOverrides'] = {
  title: { options: { maxLength: 8 } },
  teaser: { options: { minLength: 2, maxLength: 8 } },
  score: { options: { min: 1, max: 10 } },
  tags: { type: 'repeater', options: { min: 2, max: 2, fields: rows(true) } },
}
const OPEN: BootOptions['pageOverrides'] = {
  score: { options: { integer: false } },
  tags: { type: 'repeater', options: { fields: rows(false) } },
}

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function bootSite(appRoot: string, limited: boolean, options: BootOptions = {}): Promise<BootedPreset> {
  const schemaFile = join(appRoot, 'pages.body.json')
  const schema = blockSchema(blocks(limited))
  writeFileSync(schemaFile, limited ? withRules(schema) : JSON.stringify(schema))
  vi.stubEnv('KESTREL_APP_ROOT', appRoot)
  vi.stubEnv('KESTREL_BLOCK_SCHEMA', schemaFile)
  try {
    return await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      {
        pageFields,
        pageOverrides: limited ? LIMITED : OPEN,
        fieldTypes: fieldTypes(limited),
        logger: silentLogger,
        ...options,
      },
    )
  } finally {
    vi.unstubAllEnvs()
  }
}

async function serve(appRoot: string, limited: boolean): Promise<Running> {
  const preset = await bootSite(appRoot, limited)
  const app = createApp()
  app.use(createKestrelHandler(preset.kestrel, { mountPath: '/api' }))
  const server = createServer(toNodeListener(app))
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  const address = server.address()
  const base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/api`
  const login = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: ADMIN_PASSWORD }),
  })
  const session: unknown = await login.json()
  return { preset, server, base, token: isJson(session) ? String(session.token) : '' }
}

async function stop(running: Running | undefined): Promise<void> {
  if (running === undefined) return
  await new Promise<void>((closed) => {
    running.server.closeAllConnections()
    running.server.close(() => closed())
  })
  await running.preset.kestrel.stop()
}

describe('a restore from the trash brings an entry back as it was stored, against the bounds and rules its fields have since', () => {
  let appRoot = ''
  let running: Running | undefined
  let slugs = 0
  let requests = 0

  async function call(method: string, path: string, body?: unknown): Promise<Answer> {
    const response = await fetch(`${running?.base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${running?.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const json: unknown = JSON.parse((await response.text()) || '{}')
    return { status: response.status, json: isJson(json) ? json : { value: json } }
  }

  async function answered(run: Promise<Answer>): Promise<Json> {
    const { status, json } = await run
    expect(status, JSON.stringify(json)).toBe(200)
    return json
  }

  async function upload(name: string, type: string, bytes: Uint8Array): Promise<string> {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), name)
    const response = await fetch(`${running?.base}/media`, {
      method: 'POST',
      headers: { authorization: `Bearer ${running?.token}` },
      body: form,
    })
    const json: unknown = await response.json()
    expect(response.status, JSON.stringify(json)).toBe(200)
    return isJson(json) ? String(json.id) : ''
  }

  const read = (id: string, locale = 'de'): Promise<Json> =>
    answered(call('GET', `/admin/pages/${id}?locale=${locale}`))

  async function page(extra: Json): Promise<string> {
    slugs += 1
    return String(
      (
        await answered(
          call('POST', '/pages', {
            locale: 'de',
            slug: `seite-${slugs}`,
            title: 'Seite',
            status: 'draft',
            body: [],
            ...extra,
          }),
        )
      ).id,
    )
  }

  async function translated(id: string, extra: Json): Promise<void> {
    const { updatedAt } = await read(id)
    await answered(
      call('PATCH', `/pages/${id}?locale=en&expectedUpdatedAt=${String(updatedAt)}`, {
        locale: 'en',
        slug: `page-${id.slice(0, 8)}`,
        title: 'Page',
        status: 'draft',
        body: [],
        ...extra,
      }),
    )
  }

  async function stored(id: string, locales: readonly string[] = ['de']): Promise<Json[]> {
    return Promise.all(
      locales.map(async (locale) =>
        Object.fromEntries(
          Object.entries(await read(id, locale)).filter(([key]) => key !== 'createdAt' && key !== 'updatedAt'),
        ),
      ),
    )
  }

  async function entryOf(id: string, kind = 'document'): Promise<string> {
    const { items } = await answered(call('GET', '/admin/pages/trash?limit=100'))
    const entry: unknown = (Array.isArray(items) ? items : []).find(
      (item: unknown) => isJson(item) && item.documentId === id && item.kind === kind,
    )
    if (!isJson(entry)) throw new Error(`no ${kind} of ${id} in the trash`)
    return String(entry.id)
  }

  const remove = async (id: string): Promise<Json> =>
    answered(call('DELETE', `/pages/${id}?expectedUpdatedAt=${String((await read(id)).updatedAt)}`))
  const restore = async (id: string, query = ''): Promise<Answer> =>
    call('POST', `/admin/pages/trash/${await entryOf(id)}/restore${query}`, {})

  async function job(action: 'delete' | 'restore', selection: Json): Promise<Json> {
    requests += 1
    const { id } = await answered(
      call('POST', `/admin/pages/bulk/${action}`, { requestKey: `request-${requests}`, selection }),
    )
    let last: Json = {}
    await vi.waitFor(
      async () => {
        last = await answered(call('GET', `/admin/bulk-jobs/${String(id)}`))
        expect(last.state).toBe('finished')
      },
      { timeout: 30_000, interval: 25 },
    )
    return last
  }

  const kept = new Map<string, { id: string; before: Json[] }>()
  const keptOf = (name: string): { id: string; before: Json[] } => {
    const entry = kept.get(name)
    if (entry === undefined) throw new Error(`no entry "${name}"`)
    return entry
  }
  let deletion = ''
  let pdf = ''

  const over = (image: string): Record<string, Json> => ({
    list: { tags: [{}, {}, {}], score: 99 },
    'row and number': { tags: [{ label: 'too long' }, { size: 1.5 }], score: 2.5 },
    'short value': { tags: [{}], teaser: 'A' },
    text: { title: 'A title past the limit', teaser: 'A teaser past the limit' },
    rule: { mail: 'nobody', note: ' \n ', code: 'ab12' },
    'rule in a block': { body: [{ type: 'contact', props: { mail: 'nobody', code: 'ab12', intro: '<p>&nbsp;</p>' } }] },
    block: {
      body: [
        {
          type: 'gallery',
          props: {
            images: [image, image, image],
            caption: 'far too long',
            rows: [{ label: 'too long' }, { label: 'ok' }],
          },
        },
      ],
    },
  })
  const WAYS = ['single', 'selection', 'undo']
  const KINDS = ['list', 'row and number', 'short value', 'text', 'block', 'rule', 'rule in a block']

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-trash-bounds-')
    running = await serve(appRoot, false)
    const image = await upload('dot.png', 'image/png', PNG)
    pdf = await upload('notes.pdf', 'application/pdf', PDF)
    const lost = await upload('lost.png', 'image/png', PNG)
    const keep = async (name: string, extra: Json, locales: readonly string[] = ['de']): Promise<string> => {
      const id = await page(extra)
      if (locales.includes('en'))
        await translated(
          id,
          extra.title === undefined
            ? {}
            : { title: 'An English title past the limit', teaser: 'Too long as well', note: '\t' },
        )
      kept.set(name, { id, before: await stored(id, locales) })
      return id
    }
    for (const way of WAYS)
      for (const [kind, extra] of Object.entries(over(image))) await keep(`${way} ${kind}`, extra, ['de', 'en'])
    for (const way of ['single', 'selection']) for (const kind of KINDS) await remove(keptOf(`${way} ${kind}`).id)
    const undone = await Promise.all(
      KINDS.map(async (kind) => ({
        id: keptOf(`undo ${kind}`).id,
        updatedAt: (await read(keptOf(`undo ${kind}`).id)).updatedAt,
      })),
    )
    const deleted = await job('delete', { kind: 'entries', entries: undone })
    expect(deleted, JSON.stringify(deleted)).toMatchObject({ done: KINDS.length, failed: 0 })
    deletion = String(deleted.id)

    await remove(await keep('published', { title: 'A public title past the limit', status: 'published' }))
    await remove(await keep('other type', { body: [{ type: 'gallery', props: { poster: pdf } }] }))
    await remove(await keep('deleted file', { title: 'A title past the limit', shareImage: lost }))
    await remove(
      await keep('unknown block', { title: 'A title past the limit', body: [{ type: 'retired', props: {} }] }),
    )
    await remove(await keep('taken address', { title: 'A title past the limit', slug: 'taken' }))
    await keep('version', { title: 'A version past the limit' })
    const version = keptOf('version').id
    await answered(
      call('PATCH', `/pages/${version}?expectedUpdatedAt=${String((await read(version)).updatedAt)}`, {
        locale: 'de',
        title: 'Short',
      }),
    )
    const translation = await keep('translation', {}, ['de'])
    await translated(translation, { title: 'An English title past the limit' })
    keptOf('translation').before = await stored(translation, ['en'])
    await answered(
      call(
        'DELETE',
        `/pages/${translation}/translations/en?expectedUpdatedAt=${String((await read(translation)).updatedAt)}`,
      ),
    )
    await answered(call('DELETE', `/media/${lost}`))
    await stop(running)
    running = await serve(appRoot, true)
    await page({ slug: 'taken' })
  }, 120_000)

  afterAll(async () => {
    await stop(running)
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('refuses the same content in a new entry, so each value breaks its schema now', async () => {
    const image = await upload('now.png', 'image/png', PNG)
    for (const [kind, extra] of Object.entries(over(image))) {
      const refused = await call('POST', '/pages', {
        locale: 'de',
        slug: `neu-${kind}`,
        title: 'Neu',
        status: 'draft',
        body: [],
        ...extra,
      })
      expect(refused, kind).toMatchObject({ status: 400, json: { code: 'VALIDATION' } })
    }
  })

  it.each(KINDS)('restores one entry as it was stored, in every language: %s', async (kind) => {
    const { id, before } = keptOf(`single ${kind}`)
    const entry = await entryOf(id)
    const { items } = await answered(call('GET', '/admin/pages/trash?limit=100'))
    const row: unknown = (Array.isArray(items) ? items : []).find((item: unknown) => isJson(item) && item.id === entry)
    const translation: unknown = isJson(row) && Array.isArray(row.translations) ? row.translations[0] : undefined
    const back = await answered(call('POST', `/admin/pages/trash/${entry}/restore`, {}))
    await answered(
      call(
        'POST',
        `/admin/pages/trash/${isJson(translation) ? String(translation.id) : ''}/restore-translation?expectedUpdatedAt=${String(back.updatedAt)}`,
        {},
      ),
    )
    expect(await stored(id, ['de', 'en'])).toEqual(before)
  })

  it('restores a selection of such entries in a job', async () => {
    const entries = await Promise.all(
      KINDS.map(async (kind) => ({ id: await entryOf(keptOf(`selection ${kind}`).id) })),
    )
    const done = await job('restore', { kind: 'entries', entries })
    expect(done, JSON.stringify(done)).toMatchObject({ done: KINDS.length, failed: 0 })
    for (const kind of KINDS)
      expect(await stored(keptOf(`selection ${kind}`).id, ['de', 'en']), kind).toEqual(
        keptOf(`selection ${kind}`).before,
      )
  }, 60_000)

  it('undoes a bulk delete of such entries', async () => {
    const done = await job('restore', { kind: 'job', job: deletion })
    expect(done, JSON.stringify(done)).toMatchObject({ done: KINDS.length, failed: 0 })
    for (const kind of KINDS)
      expect(await stored(keptOf(`undo ${kind}`).id, ['de', 'en']), kind).toEqual(keptOf(`undo ${kind}`).before)
  }, 60_000)

  it('restores a published entry over a bound live, and a removed translation over a bound', async () => {
    const live = keptOf('published')
    expect(await restore(live.id)).toMatchObject({ status: 409, json: { details: { reason: 'confirm' } } })
    expect((await restore(live.id, '?confirmed=true')).status).toBe(200)
    expect(await stored(live.id)).toEqual(live.before)
    const { id, before } = keptOf('translation')
    await answered(
      call(
        'POST',
        `/admin/pages/trash/${await entryOf(id, 'translation')}/restore-translation?expectedUpdatedAt=${String((await read(id)).updatedAt)}`,
        {},
      ),
    )
    expect(await stored(id, ['en'])).toEqual(before)
  })

  it('refuses the next save that carries a field against its rule, naming field and rule, and takes one of another field', async () => {
    const save = async (kind: string, body: Json): Promise<Answer> => {
      const { id } = keptOf(`single ${kind}`)
      return call('PATCH', `/pages/${id}?expectedUpdatedAt=${String((await read(id)).updatedAt)}`, {
        locale: 'de',
        ...body,
      })
    }
    const values = over('')['rule'] ?? {}
    for (const [name, rule] of [
      ['mail', '(rule email)'],
      ['note', '(rule noEmptyContent)'],
      ['code', '(rule pattern, place 1 in the list)'],
    ] as const) {
      const refused = await save('rule', { [name]: values[name] })
      expect(refused, name).toMatchObject({
        status: 400,
        json: { code: 'VALIDATION', step: `validate.check:pages.${name}`, details: { fields: [{ field: name }] } },
      })
      expect(String(refused.json.error), name).toContain(rule)
    }
    expect((await save('rule', { title: 'Neu' })).status).toBe(200)
    const inBlock = await save('rule in a block', over('')['rule in a block'] ?? {})
    expect(inBlock).toMatchObject({ status: 400, json: { code: 'VALIDATION', step: 'validate.check:pages.body' } })
    for (const said of [
      '/0/props/mail must be exactly one e-mail address',
      '/0/props/code must have the form its pattern allows',
      '/0/props/intro must hold a character',
    ])
      expect(String(inBlock.json.error)).toContain(said)
  })

  it('treats a restored entry as stored content: a write that carries the field is refused, one of another field is not', async () => {
    const { id: over } = keptOf('published')
    const patch = async (body: Json): Promise<Answer> =>
      call('PATCH', `/pages/${over}?expectedUpdatedAt=${String((await read(over)).updatedAt)}`, {
        locale: 'de',
        ...body,
      })
    expect(await patch({ title: 'A public title past the limit' })).toMatchObject({
      status: 400,
      json: { code: 'VALIDATION' },
    })
    expect((await patch({ status: 'draft' })).status).toBe(200)
  })

  it('brings back an entry whose file is gone and names it, and still refuses a file of another type and a taken address, which keeps the entry in the trash', async () => {
    const refusals: [string, Json][] = [
      ['other type', { status: 400, json: { code: 'MEDIA_TYPE_NOT_ACCEPTED' } }],
      ['taken address', { status: 409, json: { details: { reason: 'path' } } }],
    ]
    expect(await restore(keptOf('deleted file').id)).toMatchObject({
      status: 200,
      json: { _missingReferences: { total: 1, references: [{ to: 'media', inTrash: false }] } },
    })
    for (const [name, refusal] of refusals) {
      expect(await restore(keptOf(name).id), name).toMatchObject(refusal)
      await expect(entryOf(keptOf(name).id), name).resolves.not.toBe('')
    }
  })

  it('brings back an entry with a block of an unknown type and names the block', async () => {
    const { id } = keptOf('unknown block')
    expect(await restore(id)).toMatchObject({ status: 200, json: { _undeclared: expect.anything() as unknown } })
    expect((await read(id)).body).toEqual([{ type: 'retired', props: {} }])
  })

  it('refuses the restore of a version over a bound, naming the field', async () => {
    const { id } = keptOf('version')
    const { items } = await answered(call('GET', `/admin/pages/${id}/revisions?locale=de`))
    const versions = (Array.isArray(items) ? items : []).filter(isJson)
    const first = versions.at(-1)
    const refused = await call(
      'POST',
      `/admin/pages/${id}/revisions/${String(first?.id)}/restore?expectedUpdatedAt=${String((await read(id)).updatedAt)}`,
      {},
    )
    expect(refused).toMatchObject({ status: 400, json: { code: 'VALIDATION' } })
    expect(String(refused.json.error)).toContain('pages.title')
  })
})

it('drops the bounds in the restores from the trash alone, those of a job included, and keeps them for a version, a working copy and an import', async () => {
  const appRoot = tempDir('kestrel-web-trash-bounds-pipelines-')
  const preset = await bootSite(appRoot, true, { features: ['eventsQueue', 'transfer'], workingCopy: true })
  const checks = preset.kestrel
    .describe()
    .pipelines.flatMap(({ name, steps }) =>
      steps
        .filter((step) => step.spec.startsWith('validate.check:pages.'))
        .map(({ spec }) => ({ name, stored: spec.endsWith('?origin=trash') })),
    )
  await preset.kestrel.stop()
  rmSync(appRoot, { recursive: true, force: true })
  const names = (stored: boolean): string[] =>
    [...new Set(checks.filter((check) => check.stored === stored).map(({ name }) => name))].sort()
  expect(names(true)).toEqual([
    'bulkRestorePageFromTrash',
    'bulkRestorePageTranslationFromTrash',
    'restorePageFromTrash',
    'restorePageTranslationFromTrash',
  ])
  expect(names(false)).toEqual([
    'applyPageWorkingCopy',
    'bulkUpdatePage',
    'checkCreatePage',
    'checkUpdatePage',
    'createPage',
    'importCreatePage',
    'importUpdatePage',
    'restorePageRevision',
    'savePageWorkingCopy',
    'updatePage',
  ])
})
