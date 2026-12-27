import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SerializedField } from './app/types/kestrel'
import { blockSchema } from './block-schema'
import { orNull } from './declared-schema'
import { fieldBoundSchemas } from './field-bounds'
import { fieldTypeSchemas, type FieldTypes, type FieldTypesModel } from './field-types'

type Schema = Record<string, unknown>

const DIRTY = '<p>Tide</p><script>alert(1)</script>'
const CLEAN = '<p>Tide</p>'
const html: Schema = { type: 'string', format: 'html' }
const tagged = (tag: string, extra: Schema = {}): Schema => ({
  type: 'object',
  properties: { type: { const: tag }, html },
  ...extra,
})

type Outcome = [value: unknown, stored: unknown]

const KINDS: Record<string, { schema: Schema; outcomes: Outcome[] }> = {
  note: {
    schema: tagged('note'),
    outcomes: [
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
      [{ html: DIRTY }, { html: CLEAN }],
      [{ type: 'other', html: DIRTY }, null],
    ],
  },
  either: {
    schema: {
      oneOf: [
        tagged('note'),
        { type: 'object', properties: { type: { const: 'quote' }, words: html }, required: ['words'] },
      ],
    },
    outcomes: [
      [
        { type: 'quote', words: DIRTY },
        { type: 'quote', words: CLEAN },
      ],
      [{ html: DIRTY }, null],
      [{ type: 'other', html: DIRTY }, null],
    ],
  },
  any: {
    schema: { anyOf: [tagged('note'), tagged('quote'), { type: 'null' }] },
    outcomes: [
      [
        { type: 'quote', html: DIRTY },
        { type: 'quote', html: CLEAN },
      ],
      [{ html: DIRTY }, { html: CLEAN }],
    ],
  },
  mixed: {
    schema: { anyOf: [tagged('note'), html] },
    outcomes: [
      [DIRTY, CLEAN],
      [{ html: DIRTY }, { html: CLEAN }],
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
    ],
  },
  several: {
    schema: {
      anyOf: [tagged('note'), tagged('quote'), { type: ['object', 'string'], format: 'html', properties: { html } }],
    },
    outcomes: [
      [DIRTY, CLEAN],
      [{ html: DIRTY }, { html: CLEAN }],
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
    ],
  },
  partly: {
    schema: { anyOf: [tagged('note'), { type: 'object', properties: { text: { type: 'string' } } }] },
    outcomes: [
      [
        { html: DIRTY, text: 'Tide' },
        { html: CLEAN, text: 'Tide' },
      ],
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
    ],
  },
  nested: {
    schema: { anyOf: [{ anyOf: [html, { type: 'null' }] }, { type: 'object', properties: { html } }] },
    outcomes: [
      [{ html: DIRTY }, { html: CLEAN }],
      [DIRTY, CLEAN],
    ],
  },
  bare: {
    schema: { anyOf: [{ properties: { html } }, html] },
    outcomes: [
      [DIRTY, CLEAN],
      [{ html: DIRTY }, { html: CLEAN }],
    ],
  },
  untyped: {
    schema: { format: 'html' },
    outcomes: [
      [DIRTY, CLEAN],
      [7, 7],
    ],
  },
  composed: {
    schema: {
      type: 'object',
      allOf: [{ properties: { html } }],
      patternProperties: { '^note': html },
      properties: { pair: { type: 'array', prefixItems: [{ type: 'string' }, html] } },
    },
    outcomes: [
      [
        { html: DIRTY, noteA: DIRTY, pair: ['a < b', DIRTY] },
        { html: CLEAN, noteA: CLEAN, pair: ['a < b', CLEAN] },
      ],
    ],
  },
  older: {
    schema: {
      anyOf: [
        { type: 'object', properties: { text: { type: 'string' } } },
        { type: 'object', properties: { html } },
      ],
    },
    outcomes: [
      [{ html: DIRTY }, { html: CLEAN }],
      [{ text: 'Tide' }, { text: 'Tide' }],
    ],
  },
  beside: {
    schema: {
      type: 'object',
      properties: { html, link: { type: 'string' } },
      anyOf: [{ required: ['html'] }, { required: ['link'] }],
    },
    outcomes: [
      [{ html: DIRTY }, { html: CLEAN }],
      [{}, null],
    ],
  },
  around: {
    schema: {
      type: 'object',
      properties: { html },
      oneOf: [
        { type: 'object', properties: { side: html }, required: ['side'] },
        { type: 'object', properties: { plain: { type: 'string' } }, required: ['plain'] },
      ],
    },
    outcomes: [
      [
        { html: DIRTY, side: DIRTY },
        { html: CLEAN, side: CLEAN },
      ],
      [{ html: DIRTY }, null],
    ],
  },
  inside: {
    schema: {
      type: 'object',
      properties: { parts: { type: 'array', items: { oneOf: [tagged('note'), tagged('quote')] } } },
    },
    outcomes: [
      [{ parts: [{ type: 'note', html: DIRTY }] }, { parts: [{ type: 'note', html: CLEAN }] }],
      [{ parts: [{ html: DIRTY }] }, null],
    ],
  },
}

const fieldTypes: FieldTypes = Object.fromEntries(
  Object.entries(KINDS).map(([name, { schema }]) => [name, { storage: 'json', schema }]),
)
const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const names = Object.keys(KINDS)

const own: Record<string, FieldTypesModel> = {
  exhibits: { kind: 'multi', fields: Object.fromEntries(names.map((name) => [name, { type: name }])) },
}
const plain: Record<string, FieldTypesModel> = {
  shown: { kind: 'multi', fields: Object.fromEntries(names.map((name) => [name, { type: 'json' }])) },
  rows: { kind: 'multi', fields: Object.fromEntries(names.map((name) => [name, { type: 'json' }])) },
}
const collectionsUi = {
  shown: { fieldOverrides: Object.fromEntries(names.map((name) => [name, { type: name }])) },
  rows: {
    fieldOverrides: Object.fromEntries(
      names.map((name) => [name, { type: 'repeater', options: { fields: { cell: { type: name } } } }]),
    ),
  },
}

const PLACES: Record<string, { key: (name: string) => string; hold: (value: unknown) => unknown }> = {
  'a field of the type': { key: (name) => `exhibits.${name}`, hold: (value) => value },
  'a json field shown as the type': { key: (name) => `shown.${name}`, hold: (value) => value },
  'a row': { key: (name) => `rows.${name}`, hold: (value) => [{ cell: value }] },
  'a block': { key: () => 'pages.body', hold: (value) => value },
}

describe('a declared field type that marks HTML in a union', () => {
  let validator: Awaited<ReturnType<typeof createValidator>>

  beforeAll(async () => {
    const body = blockSchema(
      names.map((name) => ({ name, fields: { cell: field(name) } })),
      fieldTypes,
    )
    validator = await createValidator(
      {
        schemas: {
          ...fieldTypeSchemas(own, fieldTypes),
          ...fieldBoundSchemas(plain, collectionsUi, fieldTypes),
          'pages.body': body,
        },
        maxDepth: 32,
        maxNodes: 20_000,
      },
      process.cwd(),
      silentLogger,
    )
  })
  afterAll(() => validator.close())

  describe.each(Object.entries(PLACES))('in %s', (place, { key, hold }) => {
    it.each(names)('is sanitized or refused, whatever value it holds: %s', (name) => {
      for (const [value, stored] of KINDS[name]?.outcomes ?? []) {
        const wrapped = (inner: unknown): unknown =>
          place === 'a block' ? [{ type: name, props: { cell: inner } }] : hold(inner)
        const accepted = validator.check(key(name), wrapped(value)).ok
        expect(accepted ? validator.sanitize(key(name), wrapped(value)) : null, JSON.stringify(value)).toEqual(
          stored === null ? null : wrapped(stored),
        )
      }
    })
  })
})

const $defs = {
  note: tagged('note'),
  quote: {
    type: 'object',
    properties: { type: { const: 'quote' }, words: html, inner: { $ref: '#/$defs/part' } },
    required: ['words'],
  },
  bare: { properties: { html } },
  part: { anyOf: [{ $ref: '#/$defs/note' }, { $ref: '#/$defs/quote' }] },
}

const REFERRING: Record<string, { schema: Schema; outcomes: Outcome[] }> = {
  'several branches': {
    schema: { $defs, $ref: '#/$defs/part' },
    outcomes: [
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
      [{ html: DIRTY }, { html: CLEAN }],
      [
        { type: 'quote', words: DIRTY, inner: { type: 'note', html: DIRTY } },
        { type: 'quote', words: CLEAN, inner: { type: 'note', html: CLEAN } },
      ],
      [
        { type: 'quote', words: 'Tide', inner: { html: DIRTY } },
        { type: 'quote', words: 'Tide', inner: { html: CLEAN } },
      ],
    ],
  },
  'one branch or null': {
    schema: { $defs, anyOf: [{ $ref: '#/$defs/note' }, { type: 'null' }] },
    outcomes: [
      [
        { type: 'note', html: DIRTY },
        { type: 'note', html: CLEAN },
      ],
      [{ html: DIRTY }, { html: CLEAN }],
      [null, null],
    ],
  },
  'a branch without a type': {
    schema: { $defs, anyOf: [{ $ref: '#/$defs/bare' }, { type: 'null' }] },
    outcomes: [[{ html: DIRTY }, { html: CLEAN }]],
  },
  'HTML beside the union': {
    schema: {
      $defs,
      type: 'object',
      properties: { html },
      anyOf: [{ $ref: '#/$defs/note' }, { $ref: '#/$defs/quote' }],
    },
    outcomes: [
      [
        { type: 'quote', words: DIRTY, html: DIRTY },
        { type: 'quote', words: CLEAN, html: CLEAN },
      ],
    ],
  },
}

describe('a declared field type that marks HTML behind a $ref in a union', () => {
  const types: FieldTypes = Object.fromEntries(
    Object.values(REFERRING).map(({ schema }, index) => [`part${index}`, { storage: 'json', schema }]),
  )

  it.each(Object.keys(REFERRING))('is sanitized or refused as a field of the type: %s', async (name) => {
    const type = `part${Object.keys(REFERRING).indexOf(name)}`
    const validator = await createValidator(
      {
        schemas: fieldTypeSchemas({ exhibits: { kind: 'multi', fields: { cell: { type } } } }, types),
        maxDepth: 32,
        maxNodes: 20_000,
      },
      process.cwd(),
      silentLogger,
    )
    try {
      for (const [value, stored] of REFERRING[name]?.outcomes ?? []) {
        expect(
          validator.check('exhibits.cell', value).ok ? validator.sanitize('exhibits.cell', value) : null,
          JSON.stringify(value),
        ).toEqual(stored)
      }
    } finally {
      validator.close()
    }
  })
})

describe('the schema of a declared field type', () => {
  it('is stated as the project wrote it, a union that marks HTML included', () => {
    const union: Schema = { oneOf: [tagged('note'), { type: 'string' }] }
    const recursive: Schema = {
      $defs: {
        part: { type: 'object', properties: { html, parts: { type: 'array', items: { $ref: '#/$defs/part' } } } },
      },
      $ref: '#/$defs/part',
    }
    const types: FieldTypes = {
      union: { storage: 'json', schema: union },
      recursive: { storage: 'json', schema: recursive },
    }
    expect(orNull(union)).toEqual({ anyOf: [union, { type: 'null' }] })
    expect(
      fieldTypeSchemas(
        { exhibits: { kind: 'multi', fields: { union: { type: 'union' }, recursive: { type: 'recursive' } } } },
        types,
      ),
    ).toEqual({ 'exhibits.union': union, 'exhibits.recursive': recursive })
  })
})
