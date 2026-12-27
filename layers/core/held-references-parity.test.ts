import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createContentDefault } from '@michaelthielemann/kestrel-content-default/impl'
import type { MediaFile, MediaFiles } from '@michaelthielemann/kestrel-contracts/media'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import {
  ACCEPT_KEYWORD,
  createReferencesDefault,
  REF_KEYWORD,
} from '@michaelthielemann/kestrel-references-default/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { ok } from '@michaelthielemann/kestrel/result'
import { random } from './__fixtures__/random'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { blockSchema } from './block-schema'
import { fieldBoundSchemas, referenceAccept, referenceFields } from './field-bounds'
import type { FieldTypes, FieldTypesModel } from './field-types'
import { blockReferences, heldReferences } from './held-references'

type Next = (n: number) => number

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const files = field('media', { options: { multiple: true } })
const offices = field('relation', { relation: { collection: 'offices', many: true } })

const fieldTypes: FieldTypes = {
  card: {
    storage: 'json',
    schema: {
      type: 'object',
      properties: {
        picture: { type: 'string', [REF_KEYWORD]: 'media', [ACCEPT_KEYWORD]: ['image/*'] },
        poster: { type: 'string', [REF_KEYWORD]: 'media', [ACCEPT_KEYWORD]: ['video/*'] },
        note: { type: 'string' },
        offices: { type: 'array', items: { type: 'string', [REF_KEYWORD]: 'offices' } },
        either: {
          oneOf: [
            { type: 'object', properties: { type: { const: 'file' }, id: { [REF_KEYWORD]: 'media' } } },
            { type: 'object', properties: { type: { const: 'text' }, id: { type: 'string' } } },
          ],
        },
        pair: {
          type: 'array',
          prefixItems: [{ type: 'string' }, { type: 'string', [REF_KEYWORD]: 'media' }],
          items: { type: 'string', [REF_KEYWORD]: 'offices' },
        },
      },
      patternProperties: { '^file_': { type: 'string', [REF_KEYWORD]: 'media' } },
      additionalProperties: { allOf: [{ [REF_KEYWORD]: 'offices' }] },
    },
  },
  plain: { storage: 'json', schema: { type: 'object', properties: { picture: { type: 'string' } } } },
}

const cells: Record<string, SerializedField> = {
  heading: field('text'),
  picture: { ...field('media', { options: { accept: 'image' } }), condition: { field: 'heading', is: 'x' } },
  files,
  office: field('relation', { relation: { collection: 'offices', many: false } }),
  offices,
  card: field('card'),
  plain: field('plain'),
}
const steps = field('repeater', {
  options: {
    fields: { ...cells, inner: field('repeater', { options: { fields: { picture: field('media'), offices } } }) },
  },
})
const rows: Record<string, SerializedField> = { ...cells, steps }

const blocks: SerializedBlock[] = [
  { name: 'panel', fields: rows, slots: ['main', 'aside'] },
  { name: 'strip', fields: { files, rows: steps } },
]
const model: Record<string, FieldTypesModel> = {
  exhibits: {
    kind: 'multi',
    fields: {
      cover: { type: 'ref', to: 'media' },
      office: { type: 'ref', to: 'offices' },
      panels: 'json',
      gallery: 'json',
      card: 'card',
      body: 'json',
    },
  },
}
const collectionsUi = {
  exhibits: {
    fieldOverrides: {
      panels: { type: 'repeater', options: { fields: rows } },
      gallery: { type: 'media', options: { multiple: true } },
    },
  },
}

const paper = (id: string): MediaFile => ({
  id,
  contentType: 'application/pdf',
  publishedType: 'application/pdf',
  size: 8,
  width: null,
  height: null,
  folder: '',
  filename: `${id}.pdf`,
  createdAt: 0,
})
const papers: MediaFiles = {
  file: (id) => Promise.resolve(ok(paper(id))),
  files: (ids) => Promise.resolve(ok(ids.map(paper))),
  load: (id) => Promise.resolve(ok({ file: paper(id), data: new Uint8Array(8) })),
  scan: () => Promise.resolve(ok({ items: [], next: null })),
  count: () => Promise.resolve(ok(0)),
}

let refs: ReturnType<typeof createReferencesDefault>
let db: ReturnType<typeof createPersistenceSqlite>

beforeAll(async () => {
  db = createPersistenceSqlite({ file: ':memory:' }, { logger: silentLogger })
  const content = await createContentDefault(
    {
      types: {
        exhibits: {
          kind: 'multi',
          fields: {
            cover: { type: 'ref', to: 'media' },
            office: { type: 'ref', to: 'offices' },
            panels: 'json',
            gallery: 'json',
            card: 'json',
            body: 'json',
          },
        },
        offices: { kind: 'multi', fields: { name: 'text' } },
      },
    },
    db,
  )
  const schemas = {
    ...fieldBoundSchemas(model, collectionsUi, fieldTypes),
    'exhibits.card': fieldTypes.card!.schema,
    'exhibits.body': blockSchema(blocks, fieldTypes),
  }
  refs = createReferencesDefault(
    {
      targets: { media: { media: true }, offices: { content: 'offices' } },
      accept: referenceAccept(model, collectionsUi),
      schemas: Object.fromEntries(Object.entries(schemas).map(([key, schema]) => [key, { schema }])),
    },
    content,
    db,
    Date.now,
    papers,
  )
})

afterAll(() => db.close())

const pick = <T>(next: Next, ...values: T[]): T => values[next(values.length)]!
const one = (next: Next) => pick(next, 'a', 'b', 'c', 'd', 'e', 'f', '', null)
const more = (next: Next) =>
  pick(
    next,
    null,
    [],
    Array.from({ length: next(4) }, () => one(next)),
  )
const id = (next: Next) => (next(12) === 0 ? more(next) : one(next))
const ids = (next: Next) => (next(12) === 0 ? one(next) : more(next))
const some = (next: Next, values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).filter(() => next(4) !== 0))
const list = (next: Next, entry: () => unknown) =>
  pick(
    next,
    null,
    Array.from({ length: next(4) }, () => (next(8) === 0 ? pick<unknown>(next, null, 'a', 7) : entry())),
  )

const card = (next: Next) =>
  some(next, {
    picture: id(next),
    poster: id(next),
    note: id(next),
    offices: ids(next),
    either: { type: pick(next, 'file', 'text', 'gone'), id: id(next) },
    pair: ids(next),
    file_plan: id(next),
    other: id(next),
  })

function row(next: Next, depth: number): Record<string, unknown> {
  return some(next, {
    heading: pick(next, 'x', '', 'a'),
    picture: id(next),
    files: ids(next),
    office: id(next),
    offices: ids(next),
    card: card(next),
    plain: { picture: id(next) },
    gone: id(next),
    ...(depth === 0
      ? { steps: list(next, () => row(next, 1)) }
      : { inner: list(next, () => some(next, { picture: id(next), offices: ids(next) })) }),
  })
}

function nodes(next: Next, depth: number): unknown {
  return list(next, () => {
    const type = pick(next, 'panel', 'strip', 'gone')
    return {
      type,
      props: type === 'strip' ? some(next, { files: ids(next), rows: list(next, () => row(next, 1)) }) : row(next, 0),
      ...(type === 'panel' && depth < 2
        ? { slots: { main: nodes(next, depth + 1), aside: nodes(next, depth + 1) } }
        : {}),
    }
  })
}

function ofKnownTypes(list: unknown): unknown {
  if (!Array.isArray(list)) return list
  const nodes: unknown[] = list
  return nodes.flatMap((node) => {
    if (!isRecord(node)) return [node]
    if (node.type === 'gone') return []
    return [
      isRecord(node.slots)
        ? {
            ...node,
            slots: Object.fromEntries(
              Object.entries(node.slots).map(([slot, children]) => [slot, ofKnownTypes(children)]),
            ),
          }
        : node,
    ]
  })
}

function holds(document: Record<string, unknown>) {
  const { body, ...values } = document
  const fields = Object.fromEntries(
    Object.entries(referenceFields(model, collectionsUi, fieldTypes)).map(([key, found]) => [
      key.slice('exhibits.'.length),
      found.field,
    ]),
  )
  return [
    ...heldReferences(fields, values, fieldTypes),
    ...blockReferences(new Map(blocks.map((block) => [block.name, block])), body, fieldTypes, ['body']),
  ]
}

const editor = (document: Record<string, unknown>): string[] =>
  [...new Set(holds(document).map(({ path, target, id: found }) => `${path[0]} ${target} ${found}`))].sort()

function editorAccepts(document: Record<string, unknown>): string[] {
  return holds(document)
    .flatMap(({ path, item, within = [], id: found, accept }) =>
      accept === null
        ? []
        : [`${[...path, ...(item === undefined ? [] : [item]), ...within].join('/')} ${found} ${accept.join(',')}`],
    )
    .sort()
}

async function serverAccepts(document: Record<string, unknown>): Promise<string[]> {
  const answer = await refs.refused('exhibits', document)
  if (!answer.ok) throw new Error(answer.error.message)
  return answer.value
    .map(({ field: name, path, id: found, accept }) => `${[name, ...path].join('/')} ${found} ${accept.join(',')}`)
    .sort()
}

async function server(document: Record<string, unknown>): Promise<string[]> {
  const answer = await refs.remap('exhibits', document, {})
  if (!answer.ok) throw new Error(answer.error.message)
  return answer.value.found.map(({ field: name, target, id: found }) => `${name} ${target} ${found}`).sort()
}

const document = (next: Next): Record<string, unknown> => ({
  cover: one(next),
  office: one(next),
  panels: list(next, () => row(next, 0)),
  gallery: ids(next),
  card: card(next),
  body: nodes(next, 0),
})

function withoutSeveralSchemas(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSeveralSchemas)
  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, member]) =>
          key === 'pair' || key === 'file_plan' ? [] : [[key, withoutSeveralSchemas(member)]],
        ),
      )
    : value
}

describe('the files and entries the editor finds in random documents', () => {
  it('are those the reference index finds, which counts more where a list or an object has several schemas and in blocks whose type is gone', async () => {
    let found = 0
    let beyond = 0
    for (let seed = 1; seed <= 500; seed += 1) {
      const whole = document(random(seed))
      const plain = Object.fromEntries(
        Object.entries({ ...whole, body: ofKnownTypes(whole.body) }).map(([key, value]) => [
          key,
          withoutSeveralSchemas(value),
        ]),
      )
      const [held, all] = [editor(whole), await server(whole)]
      expect(editor(plain), `seed ${seed}: ${JSON.stringify(plain)}`).toEqual(await server(plain))
      expect(
        held.filter((entry) => !all.includes(entry)),
        `seed ${seed}: ${JSON.stringify(whole)}`,
      ).toEqual([])
      found += held.length
      beyond += all.length - held.length
    }
    expect(found).toBeGreaterThan(3000)
    expect(beyond).toBeGreaterThan(0)
  })

  it('have the media types the server checks when it saves the document, at the same places', async () => {
    let found = 0
    for (let seed = 1; seed <= 500; seed += 1) {
      const whole = document(random(seed))
      const known = { ...whole, body: ofKnownTypes(whole.body) }
      const refused = await serverAccepts(known)
      expect(editorAccepts(known), `seed ${seed}: ${JSON.stringify(known)}`).toEqual(refused)
      found += refused.length
    }
    expect(found).toBeGreaterThan(1000)
  })
})

const MARK = { type: 'string', [REF_KEYWORD]: 'media' }
const TEXT = { type: 'string' }

const shapes: [
  shape: string,
  schema: Record<string, unknown>,
  value: unknown,
  held: string[],
  indexedToo?: string[],
][] = [
  ['a property', { properties: { a: MARK } }, { a: '1', b: '2' }, ['1']],
  ['a pattern of property names', { patternProperties: { '^file_': MARK } }, { file_a: '1', other: '2' }, ['1']],
  [
    'a property that a pattern names too',
    { properties: { file_a: TEXT }, patternProperties: { '^file_': MARK } },
    { file_a: '1' },
    ['1'],
  ],
  ['every other property', { properties: { a: TEXT }, additionalProperties: MARK }, { a: '1', b: '2' }, ['2']],
  ['the first entries of a list', { prefixItems: [TEXT, MARK], items: TEXT }, ['1', '2', '3'], ['2']],
  ['the other entries of a list', { prefixItems: [TEXT], items: MARK }, ['1', '2', '3'], ['2', '3'], ['1']],
  [
    'a second branch of the same type',
    {
      oneOf: [
        { type: 'object', properties: { a: TEXT } },
        { type: 'object', properties: { b: MARK } },
      ],
    },
    { b: '1' },
    ['1'],
  ],
  [
    'a branch told apart by a tag',
    {
      anyOf: [
        { properties: { type: { const: 'file' }, id: MARK } },
        { properties: { type: { const: 'text' }, id: TEXT } },
      ],
    },
    { type: 'text', id: '1' },
    [],
  ],
  ['all of several schemas', { allOf: [{ properties: { a: TEXT } }, { properties: { a: MARK } }] }, { a: '1' }, ['1']],
  [
    'a reference to the whole schema',
    { type: 'object', properties: { id: MARK, children: { type: 'array', items: { $ref: '#' } } } },
    { children: [{ id: '1', children: [{ id: '2' }] }] },
    ['1', '2'],
  ],
  [
    'a reference to a named part',
    { properties: { a: { $ref: '#file' } }, $defs: { one: { $anchor: 'file', ...MARK } } },
    { a: '1' },
    ['1'],
  ],
  ['a reference to a place', { properties: { a: { $ref: '#/$defs/file' } }, $defs: { file: MARK } }, { a: '1' }, ['1']],
  [
    'a mark beside a reference',
    { properties: { a: { $ref: '#/$defs/text', [REF_KEYWORD]: 'media' } }, $defs: { text: TEXT } },
    { a: '1' },
    ['1'],
  ],
  [
    'a chain of references',
    { properties: { a: { $ref: '#/$defs/x' } }, $defs: { x: { $ref: '#/$defs/y' }, y: MARK } },
    { a: '1' },
    ['1'],
  ],
  [
    'references in a circle',
    {
      properties: { a: { $ref: '#/$defs/x' } },
      $defs: { x: { $ref: '#/$defs/y' }, y: { $ref: '#/$defs/x', [REF_KEYWORD]: 'media' } },
    },
    { a: '1' },
    ['1'],
  ],
  [
    'a reference inside a part with an id of its own',
    {
      properties: {
        a: { $id: 'https://example.test/a', $defs: { file: MARK }, properties: { b: { $ref: '#/$defs/file' } } },
      },
    },
    { a: { b: '1' } },
    ['1'],
  ],
  [
    'a member named __proto__',
    JSON.parse(`{ "properties": { "__proto__": ${JSON.stringify(MARK)} } }`),
    JSON.parse('{ "__proto__": "1" }'),
    [],
  ],
  [
    'a branch told apart by a tag with a list of values',
    {
      anyOf: [
        { properties: { type: { enum: ['file', 'image'] }, id: MARK } },
        { properties: { type: { enum: ['text'] }, id: TEXT } },
      ],
    },
    { type: 'text', id: '1' },
    [],
    ['1'],
  ],
  ['a part nothing refers to', { properties: { a: TEXT }, $defs: { file: MARK } }, { a: '1' }, []],
  ['a mark in a default value', { properties: { a: TEXT }, default: { a: MARK } }, { a: '1' }, []],
]

describe('each shape of a schema', () => {
  const holder = field('shape')

  it.each(shapes)(
    'shows the admin what the server refuses, and the index no less: %s',
    async (_shape, schema, value, held, indexedToo = []) => {
      const admin = heldReferences({ holder }, { holder: value }, { shape: { schema } }).map(({ id: found }) => found)
      expect(admin.sort()).toEqual(held)
      const content = await createContentDefault(
        { types: { exhibits: { kind: 'multi', fields: { holder: 'json' } } } },
        db,
      )
      const index = createReferencesDefault(
        { targets: { media: { media: true } }, schemas: { 'exhibits.holder': { schema } } },
        content,
        db,
        Date.now,
        papers,
      )
      const answer = await index.remap('exhibits', { holder: value }, {})
      expect(answer.ok && answer.value.found.map(({ id: found }) => found).sort()).toEqual(
        [...indexedToo, ...held].sort(),
      )
    },
  )
})
