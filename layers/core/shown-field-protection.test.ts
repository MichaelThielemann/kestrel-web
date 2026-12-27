import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { afterAll, describe, expect, it } from 'vitest'
import { boundaryCast } from './app/utils/cast'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import { linkValueSchema } from './block-shape'
import type { SerializedFieldOverride } from './collections-ui'
import { ADMIN_FIELD_TYPES } from './field-type-names'
import { STORAGE_FIELD_TYPES, storageTypeOf, type FieldTypes, type StorageFieldType } from './field-types'
import { collectionVerbs, definePreset, presetModuleConfig, presetSchemas, type CollectionModel } from './pipelines'
import { ADMIN_PASSWORD_HASH } from './server/__fixtures__/boot-preset'

type Schema = Record<string, unknown>

const TEXT = { type: 'string' }
const HTML = { type: 'string', format: 'html' }
const ADDRESS = { type: 'string', pattern: SAFE_LINK_URL_PATTERN }

const PROTECTED: readonly Schema[] = [
  HTML,
  { ...HTML, maxLength: 24 },
  ADDRESS,
  linkValueSchema(),
  { type: 'object', properties: { html: HTML } },
  { type: 'object', properties: { html: TEXT, url: ADDRESS }, required: ['html'] },
  { type: 'object', properties: { type: { const: 'note' }, html: HTML }, required: ['type'] },
]
const PARTS: readonly Schema[] = [...PROTECTED, TEXT, { type: 'number' }]

type Form = (part: Schema, other: Schema) => Schema

const FORMS: Readonly<Record<string, Form>> = {
  'as it is': (part) => part,
  anyOf: (part, other) => ({ anyOf: [part, other] }),
  oneOf: (part, other) => ({ oneOf: [part, other] }),
  allOf: (part, other) => ({ allOf: [part, { anyOf: [other, {}] }] }),
  'if and then': (part, other) => ({ if: { type: 'string' }, then: part, else: other }),
  $ref: (part, other) => ({ $defs: { part }, anyOf: [{ $ref: '#/$defs/part' }, other] }),
  nested: (part, other) => ({
    anyOf: [
      { type: 'object', properties: { inner: part, html: other } },
      { type: 'array', items: { anyOf: [part, other] } },
      part,
    ],
  }),
  'beside a plain text': (part) => ({ anyOf: [part, TEXT] }),
}

const SCRIPT = '<p>Tide</p><script>alert(1)</script>'
const HANDLER = 'a <img src=x onerror=alert(1)>'
const UNSAFE = 'javascript:alert(1)'
const LINK = { type: 'external', url: UNSAFE }
const TEXTS = [SCRIPT, HANDLER, UNSAFE]
const VALUES: readonly unknown[] = [
  ...TEXTS,
  '/tides',
  7,
  LINK,
  { ...LINK, label: HANDLER },
  [LINK],
  [{ cell: SCRIPT }],
  [{ cell: LINK }],
  [{ cell: { html: HANDLER } }],
  ...TEXTS.flatMap((text) => [
    { html: text },
    { url: text, html: text },
    { type: 'note', html: text },
    { inner: text },
    { inner: { html: text }, html: text },
    [text],
    [{ html: text }],
  ]),
]

function randomFrom(seed: number): <T>(list: readonly T[]) => T {
  let state = seed
  return <T>(list: readonly T[]): T => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return list[((mixed ^ (mixed >>> 14)) >>> 0) % list.length]!
  }
}

interface Field {
  model: Record<string, unknown>
  ui?: SerializedFieldOverride
}

interface Comparison {
  shown: string
  base: string
  inRow?: true
  cleanOnly?: true
}

const DECLARED_STORAGES = ['json', 'richtext', 'text'] as const
const COLUMN: Partial<Record<StorageFieldType, Record<string, unknown>>> = {
  ref: { to: 'offices' },
  enum: { options: TEXTS },
}
const ROWS: SerializedFieldOverride = {
  type: 'repeater',
  options: { fields: { cell: { type: 'richtext' }, target: { type: 'link' } } },
}

function drawn(seed: number) {
  const pick = randomFrom(seed)
  const fieldTypes: FieldTypes = {}
  const fields: Record<string, Field> = {}
  const comparisons: Comparison[] = []
  const add = (field: Field): string => {
    const name = `f${Object.keys(fields).length}`
    fields[name] = field
    return name
  }
  const plain = Object.fromEntries(
    STORAGE_FIELD_TYPES.map((column) => [column, add({ model: { type: column, ...COLUMN[column] } })]),
  )
  const declare = (storage: StorageFieldType, form: Form): string => {
    const name = `t${Object.keys(fieldTypes).length}`
    fieldTypes[name] = { storage, schema: form(pick(PROTECTED), pick(PARTS)) }
    return name
  }
  const forms = Object.values(FORMS)
  const types = DECLARED_STORAGES.flatMap((storage) => forms.map((form) => ({ type: declare(storage, form), storage })))
  const builtIn = ADMIN_FIELD_TYPES.filter((type) => type !== 'relation').map((type): SerializedFieldOverride =>
    type === 'repeater' ? ROWS : { type },
  )
  for (const { type, storage } of types) {
    const own = add({ model: { type } })
    const others = types.filter((other) => other.type !== type)
    comparisons.push({ shown: own, base: plain[storage]! })
    comparisons.push({
      shown: add({ model: { type: 'json' }, ui: { type: 'repeater', options: { fields: { cell: { type } } } } }),
      base: own,
      inRow: true,
    })
    for (const ui of [...builtIn, ...forms.map(() => ({ type: pick(others).type }))]) {
      const shown = add({ model: { type }, ui })
      comparisons.push({ shown, base: own }, { shown, base: add({ model: { type: storage }, ui }) })
    }
    for (const column of STORAGE_FIELD_TYPES) {
      const shown = add({ model: { type: column, ...COLUMN[column] }, ui: { type } })
      comparisons.push({ shown, base: plain[column]! }, { shown, base: own, cleanOnly: true })
    }
  }
  for (const column of STORAGE_FIELD_TYPES) {
    for (const ui of builtIn)
      comparisons.push({ shown: add({ model: { type: column, ...COLUMN[column] }, ui }), base: plain[column]! })
  }
  return { fieldTypes, fields, comparisons }
}

const FITS: Readonly<Record<string, (value: unknown) => boolean>> = {
  text: (value) => typeof value === 'string',
  richtext: (value) => typeof value === 'string',
  slug: (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value),
  ref: (value) => typeof value === 'string',
  enum: (value) => typeof value === 'string' && TEXTS.includes(value),
  number: (value) => typeof value === 'number',
  date: (value) => typeof value === 'number',
  boolean: (value) => typeof value === 'boolean',
  json: () => true,
}

function textsOf(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  return typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, part]) => textsOf(part, `${path}/${key}`))
    : []
}

const dirtIn = (value: unknown): string[] =>
  textsOf(value)
    .filter(([, text]) => /<script|onerror/.test(text))
    .map(([path]) => path)

const cellOf = (rows: unknown): unknown => boundaryCast<{ cell: unknown }[]>(rows, 'json')[0]?.cell

type Outcome = { stored: unknown } | { refusedBy: 'column' | 'check' }
type Write = (value: unknown) => Outcome

const validators = new Map<string, Validator | null>()
afterAll(() => {
  for (const validator of validators.values()) validator?.close()
})

async function validatorOf(schema: unknown): Promise<Validator | null> {
  const key = JSON.stringify(schema)
  const known = validators.get(key)
  if (known !== undefined) return known
  const validator = await createValidator(
    { schemas: { 'exhibits.field': boundaryCast<Schema>(JSON.parse(key), 'json') }, maxDepth: 32, maxNodes: 20_000 },
    process.cwd(),
    silentLogger,
  ).catch(() => null)
  validators.set(key, validator)
  return validator
}

const PAGES: Record<string, CollectionModel> = {
  pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' } } },
  offices: { kind: 'multi', fields: { name: { type: 'text' } } },
}

function presetOf(fields: Record<string, Field>, fieldTypes: FieldTypes) {
  const collections: Record<string, CollectionModel> = {
    ...PAGES,
    exhibits: {
      kind: 'multi',
      fields: Object.fromEntries(Object.entries(fields).map(([name, { model }]) => [name, model])),
    },
  }
  const fieldOverrides = Object.fromEntries(
    Object.entries(fields).flatMap(([name, { ui }]) => (ui === undefined ? [] : [[name, ui]])),
  )
  return {
    features: [] as const,
    collections,
    collectionsUi: { exhibits: { label: { singular: 'Exhibit' }, fieldOverrides } },
    fieldTypes,
  }
}

function stepsOf(fields: Record<string, Field>, fieldTypes: FieldTypes): string[] {
  const preset = presetOf(fields, fieldTypes)
  const modules = presetModuleConfig({
    ...preset,
    dataDir: 'data',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: 'blobs' } },
    model: { types: preset.collections, defaultLocale: 'de' },
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
  })
  const { create } = collectionVerbs('exhibits', preset.collections.exhibits!)
  return pipelineSteps(definePreset({ ...preset, modules }).pipelines.find(({ name }) => name === create)?.steps ?? [])
}

function schemaOf(name: string, field: Field, fieldTypes: FieldTypes): { schema: unknown } | undefined {
  try {
    return { schema: presetSchemas(presetOf({ [name]: field }, fieldTypes))[`exhibits.${name}`] }
  } catch {
    return undefined
  }
}

async function writesOf({ fieldTypes, fields }: ReturnType<typeof drawn>): Promise<Map<string, Write>> {
  const starting: Record<string, Field> = {}
  const checked = new Map<string, Validator | null>()
  for (const [name, field] of Object.entries(fields)) {
    const found = schemaOf(name, field, fieldTypes)
    const validator = found?.schema === undefined ? null : await validatorOf(found.schema)
    if (found === undefined || (found.schema !== undefined && validator === null)) continue
    starting[name] = field
    checked.set(name, validator)
  }
  const steps = stepsOf(starting, fieldTypes)
  const plainText = (await validatorOf({}))!
  return new Map(
    Object.entries(starting).map(([name, { model }]) => {
      const validator = checked.get(name)
      const own = steps
        .filter((step) =>
          [
            `validate.sanitizeHtml:${name}`,
            `validate.sanitize:exhibits.${name}`,
            `validate.check:exhibits.${name}`,
          ].includes(step),
        )
        .map((step) => step.split(':')[0])
      const column = storageTypeOf(model, fieldTypes)
      return [
        name,
        (value) => {
          let current = value
          for (const step of own) {
            if (step === 'validate.check' && !validator!.check('exhibits.field', current).ok)
              return { refusedBy: 'check' }
            if (step === 'validate.sanitize') current = validator!.sanitize('exhibits.field', current)
            if (step === 'validate.sanitizeHtml' && typeof current === 'string')
              current = plainText.sanitizeHtml(current).html
          }
          return FITS[column ?? '']?.(current) === true ? { stored: current } : { refusedBy: 'column' }
        },
      ]
    }),
  )
}

describe('a field shown as another type', () => {
  it.each([1, 2])(
    'is stored no less clean than without that type and than a plain field shown so, and takes no value either refuses, draw %i',
    async (seed) => {
      const draw = drawn(seed)
      const writes = await writesOf(draw)
      const less: unknown[] = []
      let cleaned = 0
      let refused = 0
      for (const { shown, base, inRow, cleanOnly } of draw.comparisons) {
        const write = writes.get(shown)
        const alone = writes.get(base)
        if (write === undefined) continue
        if (alone === undefined) {
          less.push({ field: draw.fields[shown], stopsWithout: draw.fields[base], types: draw.fieldTypes })
          continue
        }
        for (const value of VALUES) {
          const expected = alone(value)
          const outcome = write(inRow ? [{ cell: value }] : value)
          const byCheck = 'refusedBy' in expected && expected.refusedBy === 'check'
          if (byCheck) refused += 1
          if ('refusedBy' in outcome || ('refusedBy' in expected && (cleanOnly || (inRow && !byCheck)))) continue
          const stored = inRow ? cellOf(outcome.stored) : outcome.stored
          const allowed = new Set('stored' in expected ? dirtIn(expected.stored) : [])
          if (dirtIn(value).length > allowed.size) cleaned += 1
          if ('refusedBy' in expected || dirtIn(stored).some((path) => !allowed.has(path))) {
            less.push({ field: draw.fields[shown], alone: draw.fields[base], types: draw.fieldTypes, value, stored })
          }
        }
      }
      expect(writes.size).toBeGreaterThan(600)
      expect(less.slice(0, 3)).toEqual([])
      expect(cleaned).toBeGreaterThan(200)
      expect(refused).toBeGreaterThan(500)
    },
    60_000,
  )
})
