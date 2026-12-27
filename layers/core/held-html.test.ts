import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { random } from './__fixtures__/random'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { blockSchema } from './block-schema'
import { fieldBoundSchemas } from './field-bounds'
import type { FieldTypes, FieldTypesModel } from './field-types'
import { blockHtml, heldHtml } from './held-html'

type Next = (n: number) => number

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const HTML = { type: 'string', format: 'html' }

const fieldTypes: FieldTypes = {
  remark: {
    storage: 'json',
    schema: {
      type: 'object',
      properties: { html: HTML, plain: { type: 'string' }, more: { type: 'array', items: HTML } },
    },
  },
  markup: { storage: 'richtext', schema: { type: 'string', maxLength: 5000 } },
  plain: { storage: 'json', schema: { type: 'object', properties: { html: { type: 'string' } } } },
}

const cells: Record<string, SerializedField> = {
  heading: field('text'),
  text: { ...field('richtext'), condition: { field: 'heading', is: 'x' } },
  remark: field('remark'),
  markup: field('markup'),
  plain: field('plain'),
}
const rows = field('repeater', {
  options: {
    fields: {
      ...cells,
      inner: field('repeater', { options: { fields: { text: field('richtext'), note: field('textarea') } } }),
    },
  },
})
const fields: Record<string, SerializedField> = { ...cells, rows }
const blocks: SerializedBlock[] = [
  { name: 'panel', fields, slots: ['main'] },
  { name: 'strip', fields: { text: field('richtext') } },
]
const model: Record<string, FieldTypesModel> = {
  exhibits: { kind: 'multi', fields: { rows: 'json', remark: 'remark' } },
}

let validator: Validator

beforeAll(async () => {
  const schemas = {
    ...fieldBoundSchemas(model, { exhibits: { fieldOverrides: { rows } } }, fieldTypes),
    'exhibits.body': blockSchema(blocks, fieldTypes),
    'exhibits.remark': fieldTypes.remark!.schema,
  }
  validator = await createValidator({ schemas, maxDepth: 64, maxNodes: 50_000 }, process.cwd(), silentLogger)
})
afterAll(() => validator.close())

const SCRIPT = '<script>x()</script>'
const number = (html: string): string => html.replace(/\D/g, '')

function documents(next: Next): { rows: unknown; remark: unknown; body: unknown } {
  let n = 0
  const text = () => `<p>${++n}</p>${SCRIPT}`
  const some = (values: Record<string, () => unknown>) =>
    Object.fromEntries(Object.entries(values).flatMap(([name, value]) => (next(4) === 0 ? [] : [[name, value()]])))
  const list = (entry: () => unknown) => Array.from({ length: next(3) }, entry)
  const remark = () => some({ html: text, plain: text, more: () => list(text) })
  const cellsOf = () =>
    some({ heading: () => (next(2) ? 'x' : text()), text, remark, markup: text, plain: () => ({ html: text() }) })
  const rowsOf = () => list(() => ({ ...cellsOf(), ...some({ inner: () => list(() => some({ text, note: text })) }) }))
  const nodes = (depth: number): unknown[] =>
    list(() =>
      next(3) === 0
        ? { type: 'strip', props: some({ text }) }
        : {
            type: 'panel',
            props: { ...cellsOf(), ...some({ rows: rowsOf }) },
            ...(depth < 2 ? { slots: { main: nodes(depth + 1) } } : {}),
          },
    )
  return { rows: rowsOf(), remark: remark(), body: nodes(0) }
}

const cleaned = (key: string, value: unknown): string[] => {
  const before = JSON.stringify(value).match(/<p>\d+<\/p><script>/g) ?? []
  const after = JSON.stringify(validator.sanitize(key, value))
  return before
    .filter((text) => !after.includes(text))
    .map(number)
    .sort()
}

describe('the HTML found in random documents', () => {
  it('is what the server cleans, in the fields of the entry, in rows and in blocks at every depth', () => {
    let found = 0
    for (let seed = 1; seed <= 300; seed += 1) {
      const { body, ...values } = documents(random(seed))
      const held = heldHtml({ rows, remark: field('remark') }, values, fieldTypes)
        .map(({ html }) => number(html))
        .sort()
      const inBlocks = blockHtml(new Map(blocks.map((block) => [block.name, block])), body, fieldTypes, ['body'])
        .map(({ html }) => number(html))
        .sort()
      expect(held, `seed ${seed}`).toEqual(
        [...cleaned('exhibits.rows', values.rows), ...cleaned('exhibits.remark', values.remark)].sort(),
      )
      expect(inBlocks, `seed ${seed}`).toEqual(cleaned('exhibits.body', body))
      found += held.length + inBlocks.length
    }
    expect(found).toBeGreaterThan(2000)
  })

  it('comes with its place and its block', () => {
    const body = [
      {
        id: 'a',
        type: 'panel',
        props: { rows: [{ inner: [{ text: '1' }] }] },
        slots: { main: [{ id: 'b', type: 'strip', props: { text: '2' } }] },
      },
      { id: 'c', type: 'gone', props: { text: '3' } },
    ]
    expect(
      blockHtml(new Map(blocks.map((block) => [block.name, block])), body, fieldTypes, ['body']).map(
        ({ path, html, blockId }) => [path.join('/'), html, blockId],
      ),
    ).toEqual([
      ['body/0/props/rows/0/inner/0/text', '1', 'a'],
      ['body/0/slots/main/0/props/text', '2', 'b'],
    ])
  })
})
