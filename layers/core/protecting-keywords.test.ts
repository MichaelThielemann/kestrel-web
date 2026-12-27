import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { ACCEPT_KEYWORD, REF_KEYWORD } from '@michaelthielemann/kestrel-references-default/impl'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SerializedField } from './app/types/kestrel'
import { serializeCollections, type CollectionUi, type SerializedFieldOverride } from './collections-ui'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import { blockSchema } from './block-schema'
import { marksHtml } from './declared-schema'
import { ADMIN_FIELD_TYPES } from './field-type-names'
import { adminTypeForStorage, STORAGE_FIELD_TYPES, type FieldTypes, type StorageFieldType } from './field-types'
import { ADMIN_PASSWORD_HASH } from './server/__fixtures__/boot-preset'
import { blockSchemaPath, ownBodySchemaPath } from './pipelines/hidden-blocks'
import {
  checkPreset,
  collectionVerbs,
  definePreset,
  presetModuleConfig,
  presetSchemas,
  referenceAccept,
  referenceSchemas,
  type CollectionModel,
} from './pipelines'

const DIRTY = '<p>Tide<script>alert(1)</script></p>'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})

const fieldTypes: FieldTypes = {
  remark: {
    storage: 'json',
    schema: { anyOf: [{ type: 'object', properties: { html: { type: 'string', format: 'html' } } }, { type: 'null' }] },
  },
  snippet: { storage: 'richtext', schema: { type: 'string', maxLength: 200 } },
  card: {
    storage: 'json',
    schema: {
      type: 'object',
      properties: { cover: { type: 'string', [REF_KEYWORD]: 'media', [ACCEPT_KEYWORD]: ['image/*'] } },
    },
  },
  plain: { storage: 'json', schema: {} },
  words: { storage: 'text', schema: { type: 'string' } },
}

interface Kind {
  field: SerializedField
  html?: unknown
}

const image = { options: { accept: 'image' } }
const images = { options: { accept: 'image', multiple: true } }
const choices = [{ value: 'high', label: 'High' }]

const VARIANTS: Readonly<Record<string, Record<string, Kind>>> = {
  richtext: { 'rich text': { field: field('richtext'), html: DIRTY } },
  choice: {
    'a choice': { field: field('choice', { options: { choices } }) },
    'a list of choices': { field: field('choice', { options: { choices, multiple: true } }) },
  },
  media: { 'a file': { field: field('media', image) }, 'a list of files': { field: field('media', images) } },
  relation: {
    'an entry': { field: field('relation', { relation: { collection: 'offices', many: false } }) },
    'a list of entries': { field: field('relation', { relation: { collection: 'offices', many: true } }) },
  },
  repeater: {
    rows: {
      field: field('repeater', {
        options: { fields: { text: field('richtext'), target: field('link'), cover: field('media', image) } },
      }),
      html: [{ text: DIRTY }],
    },
  },
  remark: { 'a declared type that holds HTML': { field: field('remark'), html: { html: DIRTY } } },
  snippet: { 'a declared type stored as rich text': { field: field('snippet'), html: DIRTY } },
  card: { 'a declared type that holds a file': { field: field('card') } },
}

const KINDS = new Map(
  [...ADMIN_FIELD_TYPES, ...Object.keys(fieldTypes)].flatMap((type) =>
    Object.entries<Kind>(VARIANTS[type] ?? { [type]: { field: field(type) } }),
  ),
)

const HOLDS = {
  text: 'a text',
  richtext: 'a text',
  slug: 'a text',
  json: 'anything',
  number: 'its own',
  boolean: 'its own',
  date: 'its own',
  enum: 'its own',
  ref: 'its own',
} as const satisfies Record<StorageFieldType, string>
const STRUCTURED = new Set(['link', 'repeater', 'dateRange', 'json'])

interface Form {
  column: StorageFieldType
  model: Record<string, unknown>
  ui?: SerializedFieldOverride
}

const isList = ({ options, relation }: SerializedField): boolean =>
  options?.multiple === true || relation?.many === true

function isText(kind: SerializedField): boolean {
  const declared = fieldTypes[kind.type]
  return declared === undefined ? !STRUCTURED.has(kind.type) && !isList(kind) : declared.storage !== 'json'
}

function ownForms(kind: SerializedField, options: SerializedFieldOverride): Record<string, Form> {
  const declared = fieldTypes[kind.type]
  if (declared !== undefined) return { 'a field of the type': { column: declared.storage, model: { type: kind.type } } }
  if (isList(kind)) return {}
  if (kind.type === 'media') return { 'a ref': { column: 'ref', model: { type: 'ref', to: 'media' }, ui: options } }
  if (kind.type === 'relation')
    return { 'a ref': { column: 'ref', model: { type: 'ref', to: kind.relation?.collection } } }
  const columns = STORAGE_FIELD_TYPES.filter(
    (column) => column !== 'enum' && column !== 'ref' && adminTypeForStorage(column) === kind.type,
  )
  return Object.fromEntries(
    columns.map((column) => [`a ${column} field`, { column, model: { type: column }, ui: options }]),
  )
}

function shownForms(kind: SerializedField, options: SerializedFieldOverride): Record<string, Form> {
  if (kind.type === 'relation') return {}
  const ui = { type: kind.type, ...options }
  const columns = STORAGE_FIELD_TYPES.filter(
    (column) => HOLDS[column] === 'anything' || (HOLDS[column] === 'a text' && isText(kind)),
  )
  return {
    ...Object.fromEntries(
      columns.map((column) => [`a ${column} field shown as it`, { column, model: { type: column }, ui }]),
    ),
    'a field of another declared type shown as it': { column: 'json', model: { type: 'plain' }, ui },
    ...(isText(kind)
      ? { 'a text field of another declared type shown as it': { column: 'text', model: { type: 'words' }, ui } }
      : {}),
  }
}

function formsOf({ field: kind }: Kind): Record<string, Form> {
  const options = kind.options === undefined ? {} : { options: kind.options }
  return { ...ownForms(kind, options), ...shownForms(kind, options) }
}

const DEPTHS = ['row', 'row in a row'] as const
type Depth = (typeof DEPTHS)[number]

const rowsOf = (fields: Record<string, SerializedField>): SerializedField => field('repeater', { options: { fields } })
const inRows = (depth: Depth, kind: SerializedField): SerializedField =>
  depth === 'row' ? rowsOf({ cell: kind }) : rowsOf({ rows: rowsOf({ cell: kind }) })
const rowsWith = (depth: Depth, value: unknown): unknown =>
  depth === 'row' ? [{ cell: value }] : [{ rows: [{ cell: value }] }]

const COLLECTIONS = { exhibits: 'multi', cabinet: 'single', settings: 'single' } as const
type Collection = keyof typeof COLLECTIONS

interface Place {
  kind: string
  form: string
  name: string
  declared: Form
  value: (html: unknown) => unknown
}

const PLACES: Place[] = [...KINDS].flatMap(([kind, definition], index) => [
  ...Object.entries(formsOf(definition)).map(([form, declared], at) => ({
    kind,
    form,
    name: `k${index}f${at}`,
    declared,
    value: (html: unknown) => html,
  })),
  ...DEPTHS.map((depth, at) => {
    const { type, options } = inRows(depth, definition.field)
    return {
      kind,
      form: `the ${depth} of a json field`,
      name: `k${index}r${at}`,
      declared: {
        column: 'json' as const,
        model: { type: 'json' },
        ui: { type, ...(options === undefined ? {} : { options }) },
      },
      value: (html: unknown) => rowsWith(depth, html),
    }
  }),
])

const modelFields = Object.fromEntries(PLACES.map(({ name, declared }) => [name, declared.model]))
const fieldOverrides = Object.fromEntries(
  PLACES.flatMap(({ name, declared }) => (declared.ui === undefined ? [] : [[name, declared.ui]])),
)

const collections: Record<string, CollectionModel> = {
  pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' } } },
  offices: { kind: 'multi', fields: { name: { type: 'text' } } },
  ...Object.fromEntries(Object.entries(COLLECTIONS).map(([name, kind]) => [name, { kind, fields: modelFields }])),
}
const collectionsUi = Object.fromEntries(
  Object.keys(COLLECTIONS).map((name) => [name, { label: { singular: name }, fieldOverrides }]),
)
const features = ['references'] as const

const schemas = presetSchemas({ features, collections, collectionsUi, fieldTypes })
const indexed = referenceSchemas({ features, collections, collectionsUi, fieldTypes })
const accepted = referenceAccept({ collections, collectionsUi })
const modules = presetModuleConfig({
  dataDir: 'data',
  blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: 'blobs' } },
  model: { types: collections, defaultLocale: 'de' },
  features,
  collectionsUi,
  fieldTypes,
  roles: { roles: { admin: ['*'] }, anonymous: [] },
  bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
})
const pipelines = definePreset({ modules, features, collections, collectionsUi, fieldTypes }).pipelines

function eachKeyword(schema: unknown, visit: (key: string, value: unknown) => void): void {
  if (typeof schema !== 'object' || schema === null) return
  for (const [key, value] of Object.entries(schema)) {
    visit(key, value)
    eachKeyword(value, visit)
  }
}

function protectionsOf(
  schema: unknown,
  held: boolean,
  runs: { check: boolean; sanitize: boolean; references: boolean; index: boolean },
): string[] {
  const found = new Set<string>()
  eachKeyword(schema, (key, value) => {
    if (key === 'format' && value === 'html' && runs.sanitize) found.add('sanitizes HTML')
    if (key === 'pattern' && value === SAFE_LINK_URL_PATTERN && runs.check) found.add('restricts a link')
    if (key === REF_KEYWORD && runs.index && held) found.add(`keeps what it holds in ${String(value)}`)
    if (key === REF_KEYWORD && runs.references && held) found.add(`checks what it refers to in ${String(value)}`)
    if (key === ACCEPT_KEYWORD && runs.references && held) found.add(`accepts ${String(value)}`)
  })
  return [...found].sort()
}

const blockKeyOf = (kind: string, depth?: Depth): string =>
  `block.k${[...KINDS.keys()].indexOf(kind)}${depth === undefined ? '' : `r${DEPTHS.indexOf(depth)}`}`
const blockSchemas = Object.fromEntries(
  [...KINDS].flatMap(([kind, { field: declared }]) =>
    [undefined, ...DEPTHS].map((depth) => [
      blockKeyOf(kind, depth),
      blockSchema(
        [{ name: 'panel', fields: { cell: depth === undefined ? declared : inRows(depth, declared) } }],
        fieldTypes,
      ),
    ]),
  ),
)

function inBlock(kind: string, depth?: Depth): string[] {
  return protectionsOf(blockSchemas[blockKeyOf(kind, depth)], true, {
    check: true,
    sanitize: true,
    references: true,
    index: true,
  })
}

function inCollection(collection: Collection, { name, declared: { model } }: Place): string[] {
  const key = `${collection}.${name}`
  const { create, update, set } = collectionVerbs(collection, collections[collection]!)
  const writes = [create, update, set].flatMap((verb) => pipelines.filter((pipeline) => pipeline.name === verb))
  expect(writes.length).toBeGreaterThan(0)
  const target = model.to
  const schema =
    target === undefined
      ? schemas[key]
      : { [REF_KEYWORD]: target, ...(accepted[key] === undefined ? {} : { [ACCEPT_KEYWORD]: accepted[key] }) }
  const [first = [], ...others] = writes.map(({ steps }) => {
    const run = new Set(pipelineSteps(steps).map((step) => step.split('?')[0]))
    const whole = run.has(`validate.sanitizeHtml:${name}`)
    return protectionsOf(whole ? { format: 'html' } : schema, target !== undefined || key in indexed, {
      check: run.has(`validate.check:${key}`),
      sanitize: whole || run.has(`validate.sanitize:${key}`),
      references: run.has(`references.check:${collection}`),
      index: run.has(`references.index:${collection}`),
    })
  })
  for (const other of others) expect(other).toEqual(first)
  return first
}

interface Difference {
  reason: string
  applies: (place: Place) => boolean
  lacks: (protection: string) => boolean
}

const REFERS = /^(accepts|keeps|checks)/

const DIFFERENCES: Difference[] = [
  {
    reason: 'the reference index reads ref and json columns only',
    applies: ({ declared }) => HOLDS[declared.column] === 'a text',
    lacks: (protection) => REFERS.test(protection),
  },
]

const EACH_COLLECTION: readonly Collection[] = ['exhibits', 'cabinet', 'settings']

describe('what the server protects', () => {
  it('is found in each kind of field that can hold HTML, a link, a file or an entry', () => {
    expect([...KINDS.keys()].filter((kind) => inBlock(kind).length > 0)).toEqual([
      'rich text',
      'link',
      'a file',
      'a list of files',
      'an entry',
      'a list of entries',
      'rows',
      'a declared type that holds HTML',
      'a declared type stored as rich text',
      'a declared type that holds a file',
    ])
  })

  it('is lacking somewhere for each difference listed, and a relation cannot be shown for a field that is no ref', () => {
    for (const { reason, applies, lacks } of DIFFERENCES) {
      expect(
        PLACES.some((place) => applies(place) && inBlock(place.kind).some(lacks)),
        reason,
      ).toBe(true)
    }
    const ui = {
      notes: {
        label: { singular: 'Note' },
        fieldOverrides: { cell: { type: 'relation', options: { collection: 'offices' } } },
      },
    }
    const { problems } = checkPreset({
      modules,
      features,
      collections: { ...collections, notes: { kind: 'multi', fields: { cell: { type: 'json' } } } },
      collectionsUi: { ...collectionsUi, ...ui },
      fieldTypes,
    })
    expect(
      problems
        .map(({ message }) => message)
        .filter((message) => message.includes('collectionsUi "notes" field "cell"')),
    ).toHaveLength(1)
  })

  it('is named at the start for each field whose file or entry the reference index does not read', () => {
    const { warnings } = checkPreset({ modules, features, collections, collectionsUi, fieldTypes })
    const named = warnings.flatMap(({ code, message }) =>
      code === 'preset/reference-not-indexed' ? (/"exhibits\.(\w+)"/.exec(message)?.[1] ?? []) : [],
    )
    const unread = PLACES.filter(
      ({ kind, declared }) =>
        HOLDS[declared.column] === 'a text' && inBlock(kind).some((protection) => REFERS.test(protection)),
    )
    expect(unread.length).toBeGreaterThan(0)
    expect(named.sort()).toEqual(unread.map(({ name }) => name).sort())
  })
})

const EDITORS = { fields: true, blocks: true } as const satisfies Record<NonNullable<CollectionUi['editor']>, true>
const COLLECTION_KINDS = { single: [false], multi: [false, true] } as const satisfies Record<
  CollectionModel['kind'],
  readonly boolean[]
>
const keysOf = <T extends object>(record: T) =>
  Object.keys(record).filter((key): key is Extract<keyof T, string> => key in record)

const bodyFields: CollectionModel['fields'] = {
  slug: { type: 'slug' },
  title: { type: 'text' },
  body: { type: 'json' },
}
const bodyForms: Record<string, CollectionModel> = {
  pages: { kind: 'multi', fields: bodyFields },
  settings: { kind: 'single', fields: bodyFields },
  ...Object.fromEntries(
    keysOf(COLLECTION_KINDS).flatMap((kind) =>
      COLLECTION_KINDS[kind].map((mount): [string, CollectionModel] => [
        `${kind}${mount ? '_mounted' : ''}`,
        { kind, ...(mount ? { mount } : {}), fields: bodyFields },
      ]),
    ),
  ),
}

describe.each(keysOf(EDITORS))('a body in a form with the editor %s', (editor) => {
  const ui = Object.fromEntries(
    Object.keys(bodyForms).map((name) => [name, { label: { singular: name, plural: name }, editor }]),
  )
  const options = { features, collections: bodyForms, collectionsUi: ui, fieldTypes }
  const stated = presetSchemas(options)
  const read = referenceSchemas(options)
  const composed = definePreset({
    ...options,
    modules: presetModuleConfig({
      dataDir: 'data',
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: 'blobs' } },
      model: { types: bodyForms, defaultLocale: 'de' },
      features,
      collectionsUi: ui,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
    }),
  }).pipelines
  const offered = serializeCollections(
    Object.fromEntries(
      Object.entries(bodyForms).map(([name, { kind }]) => [
        name,
        { kind, fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' } } },
      ]),
    ),
    ui,
    {},
  )
    .filter(({ blocks }) => blocks.enabled)
    .map(({ name }) => name)

  it('is offered as blocks in every collection or in none', () => {
    expect(offered).toEqual(editor === 'blocks' ? Object.keys(bodyForms) : [])
  })

  it.each(Object.entries(bodyForms))(
    'is checked, sanitized, held and checked for what it refers to wherever the form offers blocks: %s',
    (name, model) => {
      const key = `${name}.body`
      const { create, update, set } = collectionVerbs(name, model)
      const writes = [create, update, set].flatMap((verb) => composed.filter((pipeline) => pipeline.name === verb))
      expect(writes.length).toBeGreaterThan(0)
      for (const { name: pipeline, steps } of writes) {
        const run = new Set(pipelineSteps(steps).map((step) => step.split('?')[0]))
        const guards = [`validate.check:${key}`, `validate.sanitize:${key}`]
        const isGuarded = offered.includes(name) || model.kind === 'multi'
        expect(
          guards.filter((guard) => run.has(guard)),
          pipeline,
        ).toEqual(isGuarded ? guards : [])
        expect(
          [`references.check:${name}`, `references.index:${name}`].filter((step) => !run.has(step)),
          pipeline,
        ).toEqual([])
      }
      const schema =
        name === 'multi'
          ? ownBodySchemaPath(name)
          : offered.includes(name) || model.kind === 'multi'
            ? blockSchemaPath()
            : undefined
      expect([stated[key], read[key]]).toEqual([schema, schema])
    },
  )
})

describe.each([...KINDS.keys()])('%s', (kind) => {
  const places = PLACES.filter((place) => place.kind === kind)
  const html = KINDS.get(kind)?.html
  let validator: Awaited<ReturnType<typeof createValidator>>

  beforeAll(async () => {
    const keys = [
      ...[undefined, ...DEPTHS].map((depth) => blockKeyOf(kind, depth)),
      ...places.map(({ name }) => `exhibits.${name}`),
    ]
    const inline = Object.fromEntries(
      Object.entries({ ...schemas, ...blockSchemas }).filter(
        ([key, schema]) => typeof schema === 'object' && keys.includes(key),
      ),
    )
    validator = await createValidator({ schemas: inline, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
  })
  afterAll(() => validator.close())

  it.each(DEPTHS)('is protected in the %s of a block as in the block', (depth) => {
    expect(inBlock(kind, depth)).toEqual(inBlock(kind))
  })

  it.each(places.map((place) => [place.form, place] as const))(
    'is protected in a collection, a single collection and the settings as in a block: %s',
    (_, place) => {
      const left = DIFFERENCES.filter(({ applies }) => applies(place))
      const expected = inBlock(kind).filter((protection) => !left.some(({ lacks }) => lacks(protection)))
      const own = place.declared.column === 'richtext' && !expected.includes('sanitizes HTML') ? ['sanitizes HTML'] : []
      for (const collection of EACH_COLLECTION)
        expect(inCollection(collection, place), collection).toEqual([...expected, ...own].sort())
    },
  )

  it.each(html === undefined ? [] : [undefined, ...DEPTHS])('loses its scripts in a block, at depth %s', (depth) => {
    const value = depth === undefined ? html : rowsWith(depth, html)
    expect(
      JSON.stringify(validator.sanitize(blockKeyOf(kind, depth), [{ type: 'panel', props: { cell: value } }])),
    ).not.toContain('script')
  })

  it.each(html === undefined ? [] : places.map((place) => [place.form, place] as const))(
    'loses its scripts in a collection: %s',
    (_, { name, value }) => {
      const key = `exhibits.${name}`
      if (marksHtml(schemas[key])) expect(JSON.stringify(validator.sanitize(key, value(html)))).not.toContain('script')
    },
  )
})
