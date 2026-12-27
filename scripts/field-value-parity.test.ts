import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { blockSchema, fieldsSchema } from '../layers/core/block-schema'
import { fieldBoundSchemas } from '../layers/core/field-bounds'
import { ADMIN_FIELD_TYPES } from '../layers/core/field-type-names'
import { BUILTIN_FIELD_TYPES, fieldTypeSchemas, STORAGE_FIELD_TYPES } from '../layers/core/field-types'
import type { SerializedField } from '../layers/core/app/types/kestrel'
import declaredTypes from '../playground/shared/field-types'
import { asFieldDef, emptyForField } from '../layers/admin/app/utils/edit-form'
import { registerFieldEmpty } from '../layers/admin/app/utils/field-empty'
import { validateField } from '../layers/admin/app/utils/kestrel/field-validate'

type Validator = Awaited<ReturnType<typeof createValidator>>

const LIMITS = { maxDepth: 32, maxNodes: 20_000 }
const BOUNDS = { min: 2, max: 5, minLength: 2, maxLength: 5 }
const CHOICES = { choices: [{ value: 'a' }, { value: 'b' }] }
const KINDS = [...ADMIN_FIELD_TYPES, ...Object.keys(declaredTypes)]
const VARIANTS: [string, Partial<SerializedField>][] = [
  ['a single value', { options: CHOICES, relation: { collection: 'pages', many: false } }],
  ['a bounded value', { options: { ...CHOICES, ...BOUNDS }, relation: { collection: 'pages', many: false } }],
  [
    'a bounded list',
    { options: { ...CHOICES, ...BOUNDS, multiple: true }, relation: { collection: 'pages', many: true } },
  ],
  ['a range of times', { options: { ...CHOICES, mode: 'time' } }],
]
const CASES = KINDS.flatMap((type) =>
  VARIANTS.map(([variant, extra]): [string, string, SerializedField] => [
    type,
    variant,
    { type, required: false, unique: false, ...extra },
  ]),
)

function rowsOf(field: SerializedField): SerializedField {
  return { type: 'repeater', required: false, unique: false, options: { fields: { value: field } } }
}

function bodySchema(field: SerializedField) {
  return blockSchema([{ name: 'probe', fields: { value: field, rows: rowsOf(field) } }], declaredTypes)
}

function rowSchemas(field: SerializedField) {
  const ui = {
    pages: {
      fieldOverrides: { rows: { type: 'repeater', options: { fields: { value: field, nested: rowsOf(field) } } } },
    },
  }
  return fieldBoundSchemas({ pages: { kind: 'multi', fields: { rows: { type: 'json' } } } }, ui, declaredTypes)
}

const bodyOf = (value: unknown) => [{ type: 'probe', props: { value, rows: [{ value }] } }]
const rowOf = (value: unknown) => [{ value, nested: [{ value }] }]

describe('the server takes the value the admin writes for an empty field that is not required', () => {
  const validators: Validator[] = []

  beforeAll(() => {
    for (const [type, { empty }] of Object.entries({ ...BUILTIN_FIELD_TYPES, ...declaredTypes }))
      registerFieldEmpty(type, () => empty)
  })

  afterAll(() => {
    for (const validator of validators) validator.close()
  })

  async function problemsOf(
    schemas: Record<string, Record<string, unknown>>,
    stored: readonly unknown[],
  ): Promise<string[]> {
    const validator = await createValidator({ schemas, ...LIMITS }, process.cwd(), silentLogger)
    validators.push(validator)
    return Object.keys(schemas).flatMap((key) =>
      stored.flatMap((value) => {
        const result = validator.check(key, value)
        return result.ok
          ? []
          : result.problems.map(({ path, message }) => `${key} ${JSON.stringify(value)}: ${path} ${message}`)
      }),
    )
  }

  it('holds for a stated schema of every kind but json, which takes any value', () => {
    const open = (['block', 'collection rows'] as const).map((place) =>
      KINDS.filter((type) => {
        const { properties } = fieldsSchema(
          { value: { type, required: false, unique: false } },
          declaredTypes,
          'probe',
          place,
        )
        return JSON.stringify(properties) === JSON.stringify({ value: {} })
      }),
    )
    expect(open).toEqual([['json'], ['json']])
  })

  it.each(CASES)('%s as %s in a block and in a row of a block', async (_type, _variant, field) => {
    expect(await problemsOf({ 'pages.body': bodySchema(field) }, [emptyForField(field), null].map(bodyOf))).toEqual([])
  })

  it.each(CASES)('%s as %s in a row of a collection field', async (_type, _variant, field) => {
    const schemas = rowSchemas(field)
    expect(Object.keys(schemas)).toEqual(['pages.rows'])
    expect(await problemsOf(schemas, [emptyForField(field), null].map(rowOf))).toEqual([])
  })

  it.each(CASES)('%s as %s in a field of the collection', async (type, _variant, field) => {
    const empty = emptyForField(field)
    const isText = empty === null || typeof empty === 'string'
    const stored = [
      ...STORAGE_FIELD_TYPES.filter((name) => name !== 'richtext' || isText),
      ...(type in declaredTypes || type in BUILTIN_FIELD_TYPES ? [type] : []),
    ]
    const types = {
      pages: { kind: 'multi' as const, fields: Object.fromEntries(stored.map((name) => [name, { type: name }])) },
    }
    const ui = {
      pages: { fieldOverrides: Object.fromEntries(stored.map((name) => [name, { type, options: field.options }])) },
    }
    const schemas = { ...fieldBoundSchemas(types, ui, declaredTypes), ...fieldTypeSchemas(types, declaredTypes, ui) }
    expect(await problemsOf(schemas, empty === null ? [] : [empty])).toEqual([])
  })

  it.each<[string, Partial<SerializedField>, unknown[], unknown[]]>([
    [
      'text',
      { options: { minLength: 3, maxLength: 5 } },
      ['abc', 'abcde', '👍👍👍👍👍', ''],
      ['ab', '👍👍', 'abcdef', '👍👍👍👍👍👍'],
    ],
    ['number', {}, [0, -3, 1e21], [1.5]],
    ['number', { options: { integer: false } }, [1.5, 1.23456], []],
    ['number', { options: { decimals: 2 } }, [0.07, 19.99, 1.5, 3], [1.005, 1.239]],
    ['number', { options: { decimals: 0 } }, [3], [1.5]],
    ['number', { options: { min: 2, max: 5 } }, [2, 5], [1, 6]],
    [
      'media',
      { options: { multiple: true, min: 2, max: 3 } },
      [['a', 'b'], ['a', 'b', 'c'], []],
      [['a'], ['a', 'b', 'c', 'd']],
    ],
    [
      'choice',
      { options: { choices: ['a', 'b', 'c', 'd'].map((value) => ({ value })), multiple: true, min: 2, max: 3 } },
      [['a', 'b'], ['a', 'b', 'c'], []],
      [['a'], ['a', 'b', 'c', 'd']],
    ],
    [
      'relation',
      { relation: { collection: 'pages', many: true }, options: { min: 2, max: 3 } },
      [['a', 'b'], ['a', 'b', 'c'], []],
      [['a'], ['a', 'b', 'c', 'd']],
    ],
    ['repeater', { options: { fields: {}, min: 2, max: 3 } }, [[{}, {}], [{}, {}, {}], []], [[{}], [{}, {}, {}, {}]]],
  ])('takes and refuses a bounded %s as the admin does (%j)', async (type, own, taken, refused) => {
    const field: SerializedField = { type, required: false, unique: false, ...own }
    const body = bodySchema(field)
    const row = rowSchemas(field)
    for (const [values, expected] of [
      [taken, true],
      [refused, false],
    ] as const) {
      for (const value of values) {
        const inBlock = await problemsOf({ 'pages.body': body }, [bodyOf(value)])
        const inRow = await problemsOf(row, [rowOf(value)])
        expect({
          value,
          admin: validateField(asFieldDef(field), value) === null,
          block: inBlock.length === 0,
          row: inRow.length === 0,
        }).toEqual({ value, admin: expected, block: expected, row: expected })
      }
    }
  })

  it('bounds the length of a slug in a block or a row as little as the admin, which bounds only the address of an entry', async () => {
    const field: SerializedField = { type: 'slug', required: false, unique: false }
    const long = 'a'.repeat(SLUG_MAX_LENGTH + 1)
    expect(validateField(field, long)).toBeNull()
    expect(validateField(field, long, { entryField: true })).not.toBeNull()
    expect(await problemsOf({ 'pages.body': bodySchema(field) }, [bodyOf(long)])).toEqual([])
    expect(await problemsOf(rowSchemas(field), [rowOf(long)])).toEqual([])
  })
})
