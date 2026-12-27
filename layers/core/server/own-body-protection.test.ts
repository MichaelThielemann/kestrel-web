import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import type { SerializedBlock, SerializedField } from '../app/types/kestrel'
import { copyOf, idsIn, ownBodySchema } from '../__fixtures__/own-body-schemas'
import { random } from '../__fixtures__/random'
import { blockSchema } from '../block-schema'
import type { CollectionUi } from '../collections-ui'
import { withPointers } from '../schema-pointers'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { siteTransfer } from './__fixtures__/site-transfer'

type Values = Record<string, unknown>

interface Answer {
  status: number
  code: string | undefined
  error: string | undefined
  result: Values
}

const DIRTY = '<p>High <em>tide</em></p><img src="buoy.png" onerror="alert(1)"><script>alert(1)</script>'
const CLEAN = '<p>High <em>tide</em></p><img src="buoy.png" />'
const SAFE = { type: 'external', url: 'https://example.org/tides' }
const UNSAFE = { type: 'external', url: 'javascript:alert%281%29' }

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const cells = {
  text: field('richtext'),
  target: field('link'),
  cover: field('media', { options: { accept: 'image' } }),
  office: field('relation', { relation: { collection: 'offices', many: false } }),
}
const others = { bodyText: cells.text, mainTarget: cells.target, coverImage: cells.cover, nextOffice: cells.office }
const PANEL: SerializedBlock = {
  name: 'panel',
  fields: {
    heading: field('text', { required: true }),
    note: field('text'),
    ...cells,
    ...others,
    rows: field('repeater', { options: { fields: cells } }),
  },
  slots: ['main'],
}
const GENERATED = blockSchema([PANEL])

const panel = (props: Values, slots?: Values): Values => ({
  type: 'panel',
  props: { heading: 'Tides', ...props },
  ...(slots === undefined ? {} : { slots }),
})
const bodyWith = ({ text = CLEAN, target = SAFE, ...used }: Values): unknown[] => [
  panel({ note: 'a <b', text, ...used, rows: [{ text, target }] }, { main: [panel({ text, target })] }),
]

const SPELLED: Record<string, string> = {
  text: 'body-text',
  target: 'main-Target',
  cover: 'cover-image',
  office: 'next-office',
}
const spelled = (block: unknown): unknown => {
  const { type, props, slots } = boundaryCast<{ type: string; props: Values; slots?: { main: unknown[] } }>(
    block,
    'json',
  )
  return {
    type,
    props: Object.fromEntries(Object.entries(props).map(([name, value]) => [SPELLED[name] ?? name, value])),
    ...(slots === undefined ? {} : { slots: { main: slots.main.map(spelled) } }),
  }
}
const bodyOf = (collection: string, values: Values): unknown[] =>
  collection === 'rowan' ? bodyWith(values).map(spelled) : bodyWith(values)

const PLAIN_TEXTS = {
  $id: 'hazel.body',
  type: 'array',
  items: {
    type: 'object',
    properties: {
      type: { const: 'panel' },
      props: {
        type: 'object',
        properties: {
          text: { type: 'string', pattern: '^<p>' },
          target: { type: 'object', properties: { url: { type: 'string', pattern: '^[A-Za-z0-9:/.?=&%#_-]+$' } } },
        },
      },
      slots: { type: 'object', additionalProperties: { $ref: 'hazel.body' } },
    },
    required: ['type'],
  },
}

const NAMES = ['birch', 'cedar', 'maple'] as const

async function accepting(count: number): Promise<Values[]> {
  const pick = random(11)
  const found: Values[] = []
  while (found.length < count) {
    const own = withPointers(ownBodySchema(pick, GENERATED))
    const validator = await createValidator(
      { schemas: { 'own.body': own }, maxDepth: 64, maxNodes: 20_000, watch: false },
      '/',
      silentLogger,
    ).catch(() => undefined)
    const bodies = [bodyWith({ text: DIRTY, cover: 'f1', office: 'o1' }), bodyWith({ target: UNSAFE })]
    const isTaken = bodies.every(
      (body) =>
        validator?.check('own.body', body).ok === true && isDeepStrictEqual(validator.sanitize('own.body', body), body),
    )
    if (isTaken && bodies.flatMap((body) => idsIn(own, body)).every((id) => ['f1', 'o1'].includes(id))) found.push(own)
  }
  return found
}

const entries: ContentModelType<string> = {
  kind: 'multi',
  fields: {
    name: { type: 'text', required: true },
    status: { type: 'enum', options: ['draft', 'published'], required: true },
    body: { type: 'json' },
  },
}
const offices: ContentModelType<string> = { kind: 'multi', fields: { name: { type: 'text', required: true } } }
const workflow = { field: 'status', live: 'published', draft: 'draft' }

describe('the body of a collection with a schema of its own', () => {
  const collections = ['alder', 'rowan', 'aspen', 'hazel', ...NAMES]
  let appRoot = ''
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}
  let pictures = 0

  const running = (): BootedPreset => {
    if (preset === undefined) throw new Error('expected a booted server')
    return preset
  }
  const start = async (blocks: SerializedBlock): Promise<void> => {
    await preset?.kestrel.stop()
    preset = undefined
    writeFileSync(resolve(appRoot, 'pages.body.json'), JSON.stringify(blockSchema([blocks])))
    preset = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      {
        collections: { offices, ...Object.fromEntries(collections.map((name) => [name, entries])) },
        collectionsUi: {
          offices: { label: { singular: 'Office' } },
          ...Object.fromEntries(
            collections.map((name): [string, CollectionUi] => [name, { label: { singular: name }, workflow }]),
          ),
        },
        features: ['references', 'eventsQueue', 'transfer'],
        workingCopy: true,
        logger: silentLogger,
      },
    )
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }
  const run = async (
    pipeline: string,
    input: { params?: Record<string, string>; query?: Values; body?: Values } = {},
  ): Promise<Answer> => {
    const answer = await running().call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return {
      status: answer.status,
      code: answer.code,
      error: answer.error,
      result: boundaryCast<Values>(answer.result ?? {}, 'host'),
    }
  }
  const answered = async (answer: Promise<Answer>): Promise<Values> => {
    const { status, error, result } = await answer
    expect(status, error).toBe(200)
    return result
  }

  const used = async (): Promise<{ cover: string; office: string }> => {
    pictures += 1
    const { status, error, result } = await running().kestrel.run('uploadMedia', {
      trigger: { kind: 'http', name: 'POST /media' },
      headers,
      files: [
        {
          field: 'file',
          filename: `picture-${pictures}.png`,
          contentType: 'image/png',
          data: new Uint8Array(blankPng(pictures, 4)),
        },
      ],
    })
    expect(status, error).toBe(200)
    return {
      cover: boundaryCast<{ id: string }>(result, 'host').id,
      office: String((await answered(run('createOffices', { body: { locale: 'de', name: 'Harbour' } }))).id),
    }
  }

  const named = (collection: string): string => `${collection.charAt(0).toUpperCase()}${collection.slice(1)}`
  const read = (collection: string, id: string) => answered(run(`readAny${named(collection)}`, { params: { id } }))
  const version = async (collection: string, id: string): Promise<string> =>
    String((await read(collection, id)).updatedAt)
  const create = (collection: string, body: unknown, values: Values = {}): Promise<Answer> =>
    run(`create${named(collection)}`, { body: { locale: 'de', name: 'Tide tables', status: 'draft', body, ...values } })
  const created = async (collection: string, body: unknown, values: Values = {}): Promise<string> =>
    String((await answered(create(collection, body, values))).id)
  const update = async (collection: string, id: string, body: unknown, values: Values = {}): Promise<Answer> =>
    run(`update${named(collection)}`, {
      params: { id },
      query: { expectedUpdatedAt: await version(collection, id) },
      body: { locale: 'de', body, ...values },
    })
  const copyOfEntry = (collection: string, id: string) => answered(run(`${collection}WorkingCopy`, { params: { id } }))
  const saveCopy = async (collection: string, id: string, body: unknown): Promise<Answer> =>
    run(`save${named(collection)}WorkingCopy`, {
      params: { id },
      query: { expectedUpdatedAt: await version(collection, id) },
      body: { locale: 'de', name: 'Tide tables', body },
    })
  const applyCopy = async (collection: string, id: string): Promise<Answer> =>
    run(`apply${named(collection)}WorkingCopy`, {
      params: { id },
      query: { expectedUpdatedAt: String((await copyOfEntry(collection, id)).updatedAt) },
    })
  const restoreFirstVersion = async (collection: string, id: string): Promise<Answer> => {
    const { items } = await answered(run(`${collection}Revisions`, { params: { id } }))
    const [first] = boundaryCast<{ id: string; createdAt: number }[]>(items, 'host').sort(
      (a, b) => a.createdAt - b.createdAt,
    )
    return run(`restore${named(collection)}Revision`, {
      params: { id, revisionId: first?.id ?? '' },
      query: { expectedUpdatedAt: await version(collection, id) },
      body: {},
    })
  }
  const restoreFromTrash = async (collection: string, id: string): Promise<Answer> => {
    const { items } = await answered(run(`list${named(collection)}Trash`))
    const entry = boundaryCast<{ id: string; documentId: string }[]>(items, 'host').find(
      (item) => item.documentId === id,
    )
    return run(`restore${named(collection)}FromTrash`, { params: { entry: entry?.id ?? '' }, body: {} })
  }

  interface Stored {
    id: string
    files: { cover: string; office: string }
    unsafe: string
  }
  const before: Record<'version' | 'trash' | 'copy' | 'import', Record<string, Stored>> = {
    version: {},
    trash: {},
    copy: {},
    import: {},
  }
  let file = new Uint8Array()
  const site = siteTransfer(() => ({ preset: running(), headers }))
  const stored = (way: keyof typeof before, collection: string): Stored => {
    const found = before[way][collection]
    if (found === undefined) throw new Error(`expected an entry of ${collection}`)
    return found
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-own-body-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = resolve(appRoot, 'pages.body.json')
    mkdirSync(resolve(appRoot, 'schemas'))
    const own = [
      { type: 'array' },
      { type: 'array' },
      copyOf(GENERATED),
      PLAIN_TEXTS,
      ...(await accepting(NAMES.length)),
    ]
    collections.forEach((name, index) => {
      writeFileSync(resolve(appRoot, `schemas/${name}.body.json`), JSON.stringify(own[index]))
    })

    await start({ name: 'ticker', fields: {} })
    const unprotected = collections.filter((name) => name !== 'aspen')
    for (const collection of unprotected) {
      const files = await used()
      before.import[collection] = {
        files,
        id: await created(collection, bodyOf(collection, { text: DIRTY, ...files })),
        unsafe: await created(collection, bodyOf(collection, { target: UNSAFE })),
      }
    }
    file = await site.exported(unprotected)
    for (const collection of unprotected) {
      for (const way of ['version', 'trash', 'copy'] as const) {
        const files = await used()
        const bodies = [bodyOf(collection, { text: DIRTY, ...files }), bodyOf(collection, { target: UNSAFE })]
        const ids: string[] = []
        for (const body of bodies)
          ids.push(await created(collection, way === 'copy' ? [] : body, way === 'copy' ? { status: 'published' } : {}))
        const [id = '', unsafe = ''] = ids
        before[way][collection] = { id, files, unsafe }
        if (way === 'copy')
          for (const [index, entry] of ids.entries()) await answered(saveCopy(collection, entry, bodies[index]))
      }
      await new Promise((done) => setTimeout(done, 5))
      for (const way of ['version', 'import'] as const)
        for (const id of [stored(way, collection).id, stored(way, collection).unsafe])
          await answered(update(collection, id, []))
      for (const id of [stored('trash', collection).id, stored('trash', collection).unsafe])
        await answered(run(`delete${named(collection)}`, { params: { id } }))
    }
    await start(PANEL)
  }, 240_000)

  afterAll(async () => {
    await preset?.kestrel.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  const expectProtected = async (
    collection: string,
    id: string,
    files: { cover: string; office: string },
  ): Promise<void> => {
    expect((await read(collection, id)).body, collection).toEqual(bodyOf(collection, { text: CLEAN, ...files }))
    expect((await run('deleteMedia', { params: { id: files.cover } })).status, `${collection}, the file`).toBe(409)
    expect((await run('deleteOffices', { params: { id: files.office } })).status, `${collection}, the entry`).toBe(409)
  }
  const expectRefused = (collection: string, answer: Answer): void => {
    expect(answer, collection).toMatchObject({ status: 400, code: 'VALIDATION' })
    expect(answer.error, collection).toContain(`${collection}.body`)
  }
  const without = (name: string): string[] => collections.filter((collection) => collection !== name)

  it('is cleaned, refused with an unsafe address and holds its files when an entry is created and changed', async () => {
    for (const collection of collections) {
      const [first, second] = [await used(), await used()]
      const id = await created(collection, bodyOf(collection, { text: DIRTY, ...first }))
      await expectProtected(collection, id, first)
      await answered(update(collection, id, bodyOf(collection, { text: DIRTY, ...second })))
      await expectProtected(collection, id, second)
      expect((await run('deleteOffices', { params: { id: first.office } })).status, collection).toBe(200)
      expectRefused(collection, await create(collection, bodyOf(collection, { target: UNSAFE })))
      expectRefused(collection, await update(collection, id, bodyOf(collection, { target: UNSAFE })))
      expect((await read(collection, id)).body, collection).toEqual(bodyOf(collection, { text: CLEAN, ...second }))
    }
  }, 120_000)

  it('is cleaned, refused with an unsafe address and holds its files when a working copy is saved and applied', async () => {
    for (const collection of collections) {
      const files = await used()
      const id = await created(collection, [], { status: 'published' })
      await answered(saveCopy(collection, id, bodyOf(collection, { text: DIRTY, ...files })))
      expect((await copyOfEntry(collection, id)).snapshot, collection).toMatchObject({
        body: bodyOf(collection, { text: CLEAN, ...files }),
      })
      await answered(applyCopy(collection, id))
      await expectProtected(collection, id, files)
      expectRefused(collection, await saveCopy(collection, id, bodyOf(collection, { target: UNSAFE })))
    }
    for (const collection of without('aspen')) {
      const { id, files, unsafe } = stored('copy', collection)
      await answered(applyCopy(collection, id))
      await expectProtected(collection, id, files)
      expectRefused(collection, await applyCopy(collection, unsafe))
      expect((await read(collection, unsafe)).body, collection).toEqual([])
    }
  }, 120_000)

  it('is cleaned, refused with an unsafe address and holds its files when a version is restored', async () => {
    for (const collection of without('aspen')) {
      const { id, files, unsafe } = stored('version', collection)
      await answered(restoreFirstVersion(collection, id))
      await expectProtected(collection, id, files)
      expectRefused(collection, await restoreFirstVersion(collection, unsafe))
      expect((await read(collection, unsafe)).body, collection).toEqual([])
    }
  }, 120_000)

  it('is cleaned, refused with an unsafe address and holds its files when an entry comes back from the trash', async () => {
    for (const collection of without('aspen')) {
      const { id, files, unsafe } = stored('trash', collection)
      await answered(restoreFromTrash(collection, id))
      await expectProtected(collection, id, files)
      const asked = await restoreFromTrash(collection, unsafe)
      expect(asked, collection).toMatchObject({ status: 409, code: 'CONFLICT' })
      expect(asked.error, collection).toContain('"/body/')
      expect((await run(`readAny${named(collection)}`, { params: { id: unsafe } })).status, collection).toBe(404)
    }
  }, 120_000)

  it('is cleaned, refused with an unsafe address and holds its files when a site file is imported', async () => {
    const report = await site.imported(file)
    for (const collection of without('aspen')) {
      const { id, files, unsafe } = stored('import', collection)
      await expectProtected(collection, id, files)
      expect((await read(collection, unsafe)).body, collection).toEqual([])
      expect(report).toContain(`${collection}.body`)
    }
  }, 120_000)

  it('is judged by its own schema in everything else', async () => {
    const gap = [panel({ heading: '' })]
    const unknown = [{ type: 'ticker', props: { text: DIRTY, target: UNSAFE } }]
    expect((await create('alder', gap, { status: 'published' })).status).toBe(200)
    expect((await create('aspen', gap, { status: 'published' })).status).toBe(400)
    expect((await read('alder', await created('alder', unknown))).body).toEqual(unknown)
    expect((await create('aspen', unknown)).status).toBe(400)
    expect((await create('hazel', unknown)).status).toBe(400)
  }, 60_000)
})
