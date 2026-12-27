import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import { versionIn } from './__fixtures__/versioned'

type Json = Record<string, unknown>
type Headers = Record<string, string>

const valueOf = <T>(result: unknown): T => boundaryCast<T>(result, 'host')
const moods = (values: readonly string[], bounds: Json = {}): SerializedField => ({
  type: 'choice',
  required: false,
  unique: false,
  options: { multiple: true, choices: values.map((value) => ({ value })), ...bounds },
})

const mood = (values: readonly string[]): SerializedField => ({
  type: 'choice',
  required: false,
  unique: false,
  options: { choices: values.map((value) => ({ value })) },
})

const FIELDS: BootOptions['pageFields'] = {
  mood: { type: 'text' },
  moodKept: { type: 'json' },
  moods: { type: 'json' },
  few: { type: 'json' },
  tones: { type: 'json', localized: true },
  rows: { type: 'json' },
}
const overrides = (values: readonly string[]): NonNullable<BootOptions['pageOverrides']> => ({
  mood: { type: 'choice', options: mood(values).options },
  moodKept: { type: 'choice', options: mood(values).options },
  moods: { type: 'choice', options: moods(values).options },
  few: { type: 'choice', options: moods(values, { min: 2, max: 2 }).options },
  tones: { type: 'choice', options: moods(values).options },
  rows: {
    type: 'repeater',
    options: {
      fields: {
        mood: mood(values),
        moodKept: mood(values),
        moods: moods(values),
        few: moods(values, { min: 2, max: 2 }),
      },
    },
  },
})

const single = (values: readonly string[]): Pick<BootOptions, 'collections' | 'collectionsUi'> => ({
  collections: { tastes: { kind: 'single', fields: { title: { type: 'text' }, ...FIELDS } } },
  collectionsUi: { tastes: { fieldOverrides: overrides(values) } },
})

let appRoot = ''
let booted: BootedPreset | undefined
let headers: Headers = {}
let slugs = 0

const site = (): BootedPreset => {
  if (booted === undefined) throw new Error('no server runs')
  return booted
}

async function start(values: readonly string[]): Promise<void> {
  await booted?.kestrel.stop()
  const schemaFile = join(appRoot, 'pages.body.json')
  writeFileSync(
    schemaFile,
    JSON.stringify(
      blockSchema([
        {
          name: 'mood',
          fields: {
            mood: mood(values),
            moodKept: mood(values),
            moods: moods(values),
            few: moods(values, { min: 2, max: 2 }),
          },
        },
      ]),
    ),
  )
  vi.stubEnv('KESTREL_APP_ROOT', appRoot)
  vi.stubEnv('KESTREL_BLOCK_SCHEMA', schemaFile)
  booted = await bootPlaygroundPreset(
    appRoot,
    { roles: { admin: ['*'] }, anonymous: ['media.read'] },
    { pageFields: FIELDS, pageOverrides: overrides(values), ...single(values), logger: silentLogger },
  )
  headers = await booted.login('admin', ADMIN_PASSWORD)
}

async function stop(): Promise<void> {
  await booted?.kestrel.stop()
  booted = undefined
  vi.unstubAllEnvs()
  rmSync(appRoot, { recursive: true, force: true })
}

const create = (extra: Json) => {
  slugs += 1
  return site().call('createPage', 'POST /pages', {
    headers,
    body: { locale: 'de', slug: `seite-${slugs}`, title: 'Seite', status: 'draft', body: [], ...extra },
  })
}
const read = (id: string, locale = 'de') =>
  site().call('readAnyPage', 'GET /admin/pages/:id', { headers, params: { id }, query: { locale } })
const update = async (id: string, body: Json, locale = 'de') =>
  site().call('updatePage', 'PATCH /pages/:id', {
    headers,
    params: { id },
    query: { locale, expectedUpdatedAt: versionIn(await read(id)) },
    body: { locale, ...body },
  })

const readSingle = (locale = 'de') => site().call('getTastes', 'GET /tastes', { headers, query: { locale } })
const setSingle = async (body: Json, locale = 'de') =>
  site().call('setTastes', 'PUT /tastes', {
    headers,
    query: { locale, expectedUpdatedAt: versionIn(await readSingle(locale)) },
    body,
  })

const PLACES: Readonly<Record<string, (field: string, value: unknown) => Json>> = {
  collection: (field, value) => ({ [field]: value }),
  block: (field, value) => ({ body: [{ type: 'mood', props: { [field]: value } }] }),
  row: (field, value) => ({ rows: [{ [field]: value }] }),
}

describe.each(Object.keys(PLACES))('a choice with several values in a %s', (place) => {
  const write = (field: string, value: unknown) => create(PLACES[place]?.(field, value) ?? {})

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-choice-values-')
    await start(['mild', 'hot'])
  })
  afterAll(stop)

  it.each([
    ['mild'],
    [3],
    [true],
    [{}],
    [['gone']],
    [['mild', 'gone']],
    [[3]],
    [[null]],
    [[['mild']]],
    [[{ value: 'mild' }]],
  ])('is refused with %j, which is no list of its choices', async (value) => {
    for (const field of ['moods', 'few']) {
      const refused = await write(field, value)
      expect(refused, field).toMatchObject({ status: 400, code: 'VALIDATION' })
      expect(String(refused.error), field).toContain(place === 'collection' ? `pages.${field}` : field)
    }
  })

  it.each([[null], [[]], [['mild', 'hot']], [['hot', 'mild']], [['mild', 'mild']]])('takes %j', async (value) => {
    for (const field of ['moods', 'few']) {
      const taken = await write(field, value)
      expect(taken.status, taken.error).toBe(200)
      expect((await read(valueOf<{ id: string }>(taken.result).id)).result).toMatchObject(
        PLACES[place]?.(field, value) ?? {},
      )
    }
  })
})

describe.each(Object.keys(PLACES))('a choice with one value in a %s', (place) => {
  const write = (field: string, value: unknown) => create(PLACES[place]?.(field, value) ?? {})

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-choice-value-')
    await start(['mild', 'hot'])
  })
  afterAll(stop)

  it.each([['gone'], [''], [3], [true], [{}], [['mild']]])(
    'is refused with %j, which is none of its choices',
    async (value) => {
      for (const field of ['mood', 'moodKept']) {
        const refused = await write(field, value)
        expect(refused, field).toMatchObject({ status: 400, code: 'VALIDATION' })
        expect(String(refused.error), field).toContain(field)
      }
    },
  )

  it.each([[null], ['mild'], ['hot']])('takes %j', async (value) => {
    for (const field of ['mood', 'moodKept']) {
      const taken = await write(field, value)
      expect(taken.status, taken.error).toBe(200)
      expect((await read(valueOf<{ id: string }>(taken.result).id)).result).toMatchObject(
        PLACES[place]?.(field, value) ?? {},
      )
    }
  })
})

describe('a choice in a single entry and in a translation', () => {
  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-choice-values-writes-')
    await start(['mild', 'hot'])
  })
  afterAll(stop)

  const translate = async (tones: unknown, original: Json = {}) => {
    const { id } = valueOf<{ id: string }>((await create(original)).result)
    return {
      id,
      translated: await update(id, { slug: `page-${slugs}`, title: 'Page', status: 'draft', body: [], tones }, 'en'),
    }
  }

  it.each([['mild'], [3], [{}], [['gone']], [['mild', 'gone']]])(
    'is refused with %j, naming the field',
    async (value) => {
      const set = await setSingle({ title: 'Titel', moods: value })
      expect(set).toMatchObject({ status: 400, code: 'VALIDATION' })
      expect(set.error).toContain('tastes.moods')

      const { translated } = await translate(value)
      expect(translated).toMatchObject({ status: 400, code: 'VALIDATION' })
      expect(translated.error).toContain('pages.tones')
    },
  )

  it('is refused with a value that is not the one it may hold, naming the field', async () => {
    const set = await setSingle({ title: 'Titel', mood: 'gone' })
    expect(set).toMatchObject({ status: 400, code: 'VALIDATION' })
    expect(set.error).toContain('tastes.mood')
  })

  it('is taken with its choices', async () => {
    const values = { mood: 'hot', moods: ['hot'], few: ['mild', 'hot'], tones: ['mild'] }
    const set = await setSingle({ title: 'Titel', ...values })
    expect(set.status, set.error).toBe(200)
    expect((await readSingle()).result).toMatchObject(values)

    const { id, translated } = await translate(['hot'], { tones: ['mild'] })
    expect(translated.status, translated.error).toBe(200)
    expect((await read(id, 'en')).result).toMatchObject({ tones: ['hot'] })
    expect((await read(id)).result).toMatchObject({ tones: ['mild'] })
  })
})

describe('a value stored before its choice was removed', () => {
  const STORED = { mood: 'gone', moodKept: 'gone', moods: ['mild', 'gone'], few: ['gone', 'gone'] }
  const NESTED = {
    body: [{ type: 'mood', props: { mood: 'gone', moods: ['gone'] } }],
    rows: [{ mood: 'gone', moods: ['mild', 'gone'] }],
  }
  const kept: Record<string, string> = {}

  const keep = async (name: string, extra: Json = STORED): Promise<string> => {
    const created = await create(extra)
    expect(created.status, created.error).toBe(200)
    const { id } = valueOf<{ id: string }>(created.result)
    kept[name] = id
    return id
  }
  const idOf = (name: string): string => kept[name] ?? ''
  const remove = async (id: string): Promise<void> => {
    const removed = await site().call('deletePage', 'DELETE /pages/:id', {
      headers,
      params: { id },
      query: { expectedUpdatedAt: versionIn(await read(id)) },
    })
    expect(removed.status, removed.error).toBeLessThan(300)
  }
  const inTrash = async (id: string, kind = 'document'): Promise<string> => {
    const { items } = valueOf<{ items: { id: string; documentId: string; kind: string }[] }>(
      (await site().call('listPagesTrash', 'GET /admin/pages/trash', { headers, query: { limit: '100' } })).result,
    )
    return items.find((item) => item.documentId === id && item.kind === kind)?.id ?? ''
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-choice-values-removed-')
    await start(['mild', 'hot', 'gone'])
    await keep('open')
    const set = await setSingle({ title: 'Titel', moods: STORED.moods })
    expect(set.status, set.error).toBe(200)
    await remove(await keep('single', { ...STORED, ...NESTED }))
    await remove(await keep('selection'))
    const translated = await keep('translation', {})
    const made = await update(
      translated,
      { slug: 'page', title: 'Page', status: 'draft', body: [], tones: ['gone'] },
      'en',
    )
    expect(made.status, made.error).toBe(200)
    const dropped = await site().call('deletePageTranslation', 'DELETE /pages/:id/translations/:locale', {
      headers,
      params: { id: translated, locale: 'en' },
      query: { locale: 'en', expectedUpdatedAt: versionIn(await read(translated)) },
    })
    expect(dropped.status, dropped.error).toBeLessThan(300)
    const versions = await keep('version')
    expect((await update(versions, { mood: 'mild', moodKept: null, moods: ['mild'], few: [] })).status).toBe(200)
    await start(['mild', 'hot'])
  }, 60_000)
  afterAll(stop)

  it('stays with a save of another field, and is refused, naming the field, by a save that carries it', async () => {
    const id = idOf('open')
    expect((await update(id, { title: 'Neu' })).status).toBe(200)
    expect((await read(id)).result).toMatchObject({ title: 'Neu', ...STORED })
    for (const field of ['mood', 'moodKept', 'moods'] as const) {
      const refused = await update(id, { [field]: STORED[field] })
      expect(refused, field).toMatchObject({ status: 400, code: 'VALIDATION' })
      expect(refused.error).toContain(`pages.${field}`)
    }
  })

  it('is refused by the save of a single entry that sends it back and cleared by one that leaves it out, which replaces the whole entry', async () => {
    const refused = await setSingle({ title: 'Neu', moods: STORED.moods })
    expect(refused).toMatchObject({ status: 400, code: 'VALIDATION' })
    expect(refused.error).toContain('tastes.moods')
    expect((await readSingle()).result).toMatchObject({ title: 'Titel', moods: STORED.moods })
    const left = await setSingle({ title: 'Neu' })
    expect(left.status, left.error).toBe(200)
    expect(valueOf<Json>((await readSingle()).result).moods ?? null).toBeNull()
  })

  it('comes back from the trash as it was stored, and the answer names where: one entry, a selection and a translation', async () => {
    const single = await site().call('restorePageFromTrash', 'POST /admin/pages/trash/:entry/restore', {
      headers,
      params: { entry: await inTrash(idOf('single')) },
      body: {},
    })
    expect(single.status, single.error).toBe(200)
    expect((await read(idOf('single'))).result).toMatchObject({ ...STORED, ...NESTED })
    const named = [
      '/body/0/props/mood',
      '/body/0/props/moods/0',
      '/mood',
      '/moodKept',
      '/moods/1',
      '/few/0',
      '/few/1',
      '/rows/0/mood',
      '/rows/0/moods/1',
    ]
    expect(single.result).toMatchObject({ _unoffered: { gaps: [{ locale: 'de', paths: named, total: named.length }] } })

    const started = await site().call('startBulkPageRestore', 'POST /admin/pages/bulk/restore', {
      headers,
      body: { requestKey: 'back', selection: { kind: 'entries', entries: [{ id: await inTrash(idOf('selection')) }] } },
    })
    expect(started.status, started.error).toBe(200)
    const job = valueOf<{ id: string }>(started.result).id
    await vi.waitFor(
      async () =>
        expect(
          (await site().call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id: job } })).result,
        ).toMatchObject({ state: 'finished', done: 1, failed: 0 }),
      { timeout: 20_000 },
    )
    expect((await read(idOf('selection'))).result).toMatchObject(STORED)

    const id = idOf('translation')
    const translation = await site().call(
      'restorePageTranslationFromTrash',
      'POST /admin/pages/trash/:entry/restore-translation',
      {
        headers,
        params: { entry: await inTrash(id, 'translation') },
        query: { expectedUpdatedAt: versionIn(await read(id)) },
        body: {},
      },
    )
    expect(translation.status, translation.error).toBe(200)
    expect(translation.result).toMatchObject({
      _unoffered: { gaps: [{ locale: 'en', paths: ['/tones/0'], total: 1 }] },
    })
    expect((await read(id, 'en')).result).toMatchObject({ tones: ['gone'] })
  }, 40_000)

  it('is refused by the restore of a version, naming the field', async () => {
    const id = idOf('version')
    const listed = await site().call('pageRevisions', 'GET /admin/pages/:id/revisions', {
      headers,
      params: { id },
      query: { locale: 'de' },
    })
    const first = valueOf<{ items: { id: string }[] }>(listed.result).items.at(-1)?.id ?? ''
    const refused = await site().call('restorePageRevision', 'POST /admin/pages/:id/revisions/:revisionId/restore', {
      headers,
      params: { id, revisionId: first },
      query: { locale: 'de', expectedUpdatedAt: versionIn(await read(id)) },
    })
    expect(refused).toMatchObject({ status: 400, code: 'VALIDATION' })
    expect(refused.error).toMatch(/pages\.(mood|moodKept|moods|few)/)
  })
})
