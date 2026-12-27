import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { describe, expect, it } from 'vitest'
import { random } from '../layers/core/__fixtures__/random'
import { collectionFieldSchemas } from '../layers/core/field-bounds'
import type { FieldTypes } from '../layers/core/field-types'
import type { SerializedField } from '../layers/core/app/types/kestrel'
import { validateField } from '../layers/admin/app/utils/kestrel/field-validate'

type Next = (n: number) => number

const fieldTypes: FieldTypes = {
  code: { storage: 'text', schema: { type: 'string' } },
  amount: { storage: 'number', schema: { type: 'number' } },
  list: { storage: 'json', schema: { type: ['array', 'null'] } },
  handle: { storage: 'slug', schema: { type: 'string' } },
  blob: { storage: 'json', schema: {} },
  option: { storage: 'enum', schema: { type: 'string' } },
  stamp: { storage: 'date', schema: {} },
  prose: { storage: 'richtext', schema: { type: ['string', 'null'] } },
  referring: {
    storage: 'text',
    schema: { $ref: '#/$defs/word', $defs: { word: { type: 'string', pattern: '^[a-z]*$' } } },
  },
}

const markup = (next: Next): string =>
  ['', 'ab', '<p></p>', '<p>ab</p>', '<p>abcdef</p>', 'abcdefgh', 'a\u{1F600}bcde'][next(7)] ?? ''

const cells: Record<string, SerializedField> = {
  label: { type: 'text', required: false, unique: false, options: { maxLength: 3 } },
  count: { type: 'number', required: false, unique: false, options: { max: 4 } },
}

const shown: [
  name: string,
  declared: string,
  type: 'text' | 'number' | 'repeater',
  options: Record<string, unknown>,
  value: (next: Next) => unknown,
][] = [
  ['a text', 'code', 'text', { minLength: 2, maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a number', 'amount', 'number', { min: 2, max: 7 }, (next) => next(12) - 2 + (next(4) === 0 ? 0.5 : 0)],
  ['a number that takes fractions', 'amount', 'number', { integer: false, min: 1, max: 5 }, (next) => next(70) / 10],
  ['a list', 'list', 'repeater', { min: 2, max: 3, fields: {} }, (next) => Array.from({ length: next(6) }, () => ({}))],
  ['a text stored as a slug', 'handle', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a text stored as json', 'blob', 'text', { minLength: 2, maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a text stored as a choice', 'option', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a text stored as a date', 'stamp', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a number stored as json', 'blob', 'number', { min: 2, max: 7 }, (next) => next(12) - 2 + (next(4) === 0 ? 0.5 : 0)],
  ['a number stored as a date', 'stamp', 'number', { max: 5 }, (next) => next(12)],
  [
    'a text of a type whose schema refers to itself',
    'referring',
    'text',
    { maxLength: 5 },
    (next) => 'abcdefgh'.slice(0, next(9)),
  ],
  ['a built-in slug', 'slug', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a built-in json', 'json', 'text', { minLength: 2, maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a built-in choice', 'enum', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a built-in date', 'date', 'text', { maxLength: 5 }, (next) => 'abcdefgh'.slice(0, next(9))],
  ['a built-in rich text', 'richtext', 'text', { minLength: 6, maxLength: 9 }, markup],
  ['a rich text of a type of your own', 'prose', 'text', { minLength: 6, maxLength: 9 }, markup],
]

describe('a field of a declared type that the admin shows as a built-in one', () => {
  it.each(shown)(
    'is bounded on the server as in the editor, shown as %s',
    async (_name, declared, type, options, value) => {
      const schemas = collectionFieldSchemas(
        { notes: { kind: 'multi', fields: { cell: { type: declared } } } },
        { notes: { fieldOverrides: { cell: { type, options } } } },
        fieldTypes,
      )
      const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
      const field: SerializedField = { type, required: false, unique: false, options }
      let refused = 0
      for (let seed = 1; seed <= 200; seed += 1) {
        const given = value(random(seed))
        const taken = validator.check('notes.cell', given).ok
        expect(taken, `seed ${seed}: ${JSON.stringify(given)}`).toBe(validateField(field, given) === null)
        refused += taken ? 0 : 1
      }
      validator.close()
      expect(refused).toBeGreaterThan(0)
    },
  )

  it('leaves the members of a row that the form does not show to the schema of the type', async () => {
    const options = { max: 2, fields: { label: cells.label } }
    const schemas = collectionFieldSchemas(
      { notes: { kind: 'multi', fields: { cell: { type: 'list' } } } },
      { notes: { fieldOverrides: { cell: { type: 'repeater', options } } } },
      fieldTypes,
    )
    const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
    expect(validator.check('notes.cell', [{ id: 'a', label: 'abc' }]).ok).toBe(true)
    expect(validator.check('notes.cell', [{ id: 'a' }, { id: 'b' }, { id: 'c' }]).ok).toBe(false)
    validator.close()
  })

  it.each<[string, Record<string, unknown>]>([
    ['by itself', { type: ['array', 'null'], prefixItems: [{ type: 'object' }], unevaluatedItems: false }],
    [
      'with a reference',
      {
        type: ['array', 'null'],
        prefixItems: [{ $ref: '#/$defs/row' }],
        unevaluatedItems: false,
        $defs: { row: { type: 'object' } },
      },
    ],
    [
      'under an id of its own',
      {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.test/list',
        type: ['array', 'null'],
        prefixItems: [{ $ref: '#/$defs/row' }],
        unevaluatedItems: false,
        $defs: { row: { type: 'object' } },
      },
    ],
    [
      'with a reference to one of its places',
      {
        type: ['array', 'null'],
        prefixItems: [{ type: 'object' }],
        unevaluatedItems: false,
        not: { contains: { not: { $ref: '#/prefixItems/0' } } },
      },
    ],
  ])('keeps a list closed that the schema of its type closes %s', async (_name, schema) => {
    const options = { max: 5, fields: { label: cells.label } }
    const schemas = collectionFieldSchemas(
      { notes: { kind: 'multi', fields: { cell: { type: 'closed' } } } },
      { notes: { fieldOverrides: { cell: { type: 'repeater', options } } } },
      { closed: { storage: 'json', schema } },
    )
    const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
    expect(validator.check('notes.cell', [{ label: 'a' }]).ok).toBe(true)
    expect(validator.check('notes.cell', [{ label: 'a' }, { label: 'b' }]).ok).toBe(false)
    expect(validator.check('notes.cell', [{ label: 'abcd' }]).ok).toBe(false)
    validator.close()
  })

  it('bounds the cells of the rows of a list on the server', async () => {
    const options = { fields: cells }
    const schemas = collectionFieldSchemas(
      { notes: { kind: 'multi', fields: { cell: { type: 'list' } } } },
      { notes: { fieldOverrides: { cell: { type: 'repeater', options } } } },
      fieldTypes,
    )
    const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
    expect(validator.check('notes.cell', [{ label: 'abc', count: 4 }]).ok).toBe(true)
    expect(validator.check('notes.cell', [{ label: 'abcd' }]).ok).toBe(false)
    expect(validator.check('notes.cell', [{ count: 5 }]).ok).toBe(false)
    validator.close()
  })
})
