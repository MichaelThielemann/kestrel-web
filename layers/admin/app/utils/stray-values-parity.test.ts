import { describe, expect, it } from 'vitest'
import { blockWalk } from '#kestrel-core/__fixtures__/block-walk'
import { random } from '#kestrel-core/__fixtures__/random'
import { collectionFieldSchemas } from '#kestrel-core/field-bounds'
import { ADMIN_FIELD_TYPES } from '#kestrel-core/field-type-names'
import type { FieldTypes } from '#kestrel-core/field-types'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { undeclaredIn } from '#kestrel-core/undeclared'
import { withoutStrays, type StraySchema } from './stray-values'

type Next = (n: number) => number

const closed = (properties: Record<string, unknown>) => ({ type: 'object', properties, additionalProperties: false })
const day = closed({ type: { const: 'day' }, open: { type: 'string' } })
const pause = closed({ type: { const: 'pause' } })
const fieldTypes: FieldTypes = {
  hours: {
    storage: 'json',
    schema: closed({ note: { type: 'string' }, days: { type: 'array', items: { oneOf: [day, pause] } } }),
  },
  loose: { storage: 'json', schema: { type: 'object', properties: { note: { type: 'string' } } } },
}

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const cells = { label: field('text'), size: field('number'), target: field('link'), hours: field('hours') }
const lines = field('repeater', {
  options: { fields: { ...cells, parts: field('repeater', { options: { fields: cells } }) } },
})
const blocks: SerializedBlock[] = [
  {
    name: 'panel',
    fields: { ...cells, lines, period: field('dateRange'), free: field('json'), loose: field('loose') },
    slots: ['main', 'aside'],
  },
  { name: 'strip', fields: { ...cells } },
]
const schema: StraySchema = { fields: {}, blocks, fieldTypes }
const found = (body: unknown, own: readonly SerializedBlock[]) =>
  undeclaredIn('body', body, { fields: {}, blocksField: 'body', blocks: own, fieldTypes })

const STRAYS: Record<string, unknown> = {
  old: 'x',
  shown: false,
  count: 0,
  empty: '',
  list: [],
  nested: { a: [''] },
  picked: ['a', 'b'],
}

function extra(next: Next): Record<string, unknown> {
  const names = Object.keys(STRAYS)
  return next(3) === 0
    ? Object.fromEntries(
        [names[next(names.length)] ?? 'old', names[next(names.length)] ?? 'old'].map((name) => [name, STRAYS[name]]),
      )
    : {}
}

const list = <T>(next: Next, entry: () => T): T[] => Array.from({ length: next(3) }, entry)
const maybe = (next: Next, name: string, value: () => unknown): Record<string, unknown> =>
  next(2) === 0 ? { [name]: value() } : {}
const hours = (next: Next) => ({
  ...maybe(next, 'note', () => 'n'),
  days: list(next, () => ({
    type: ['day', 'pause', 'gone'][next(3)],
    ...maybe(next, 'open', () => '9'),
    ...extra(next),
  })),
  ...extra(next),
})
const values = (next: Next): Record<string, unknown> => ({
  ...maybe(next, 'label', () => 'l'),
  ...maybe(next, 'size', () => 1),
  ...maybe(next, 'target', () => ({ type: 'external', url: '/a', ...extra(next) })),
  ...maybe(next, 'hours', () => hours(next)),
  ...extra(next),
})
const row = (next: Next) => ({ ...values(next), parts: list(next, () => values(next)) })
const panel = (next: Next) => ({
  lines: list(next, () => row(next)),
  ...maybe(next, 'period', () => ({ from: 1, to: null, ...extra(next) })),
  free: extra(next),
  loose: extra(next),
})

function block(next: Next, depth: number): Record<string, unknown> {
  const type = ['panel', 'strip', 'gone'][next(5) % 3] ?? 'panel'
  const children = () => (depth > 2 ? [] : list(next, () => block(next, depth + 1)))
  return {
    id: `b${next(1000)}`,
    type,
    props: { ...values(next), ...(type === 'panel' ? panel(next) : {}) },
    ...(next(2) === 0
      ? { slots: { ...(type === 'panel' ? { main: children() } : {}), ...(next(4) === 0 ? { side: children() } : {}) } }
      : {}),
    ...extra(next),
  }
}

describe('withoutStrays and the schema of the server', () => {
  const walk = blockWalk(blocks, fieldTypes)

  it('takes out what the server refuses as undeclared, no more and no less', () => {
    const next = random(7)
    let count = 0
    for (let round = 0; round < 400; round += 1) {
      const body = list(next, () => block(next, 0))
      const { values: kept, strays } = withoutStrays({ body }, ['body'], 'body', schema, { dropBlocks: true })
      const places = walk.undeclared(body)
      expect(found(body, blocks)).toEqual(places)
      expect(
        strays
          .map(({ path }) => path.slice(1))
          .every((path) => places.some((place) => JSON.stringify(place.path) === JSON.stringify(path))),
      ).toBe(true)
      expect(kept.body).toEqual(walk.withoutUndeclared(body))
      expect(walk.undeclared(kept.body)).toEqual([])
      if (places.length === 0) expect(kept.body).toBe(body)
      count += places.length
    }
    expect(count).toBeGreaterThan(400)
  })

  it.each([...ADMIN_FIELD_TYPES, ...Object.keys(fieldTypes)])(
    'judges the value of a field of the type %s like the server',
    (type) => {
      const inner = { label: field('text') }
      const held = {
        extra: 'x',
        type: 'external',
        url: '/a',
        from: 1,
        to: 2,
        note: 'n',
        days: [{ type: 'day', extra: 1 }, { type: 'gone' }],
      }
      const own: SerializedBlock[] = [
        {
          name: 'one',
          fields: {
            it: field(type, {
              options: { fields: inner, choices: [{ value: 'a' }] },
              relation: { collection: 'team', many: false },
            }),
          },
        },
      ]
      const nested: SerializedBlock[] = [
        { name: 'one', fields: { rows: field('repeater', { options: { fields: own[0]?.fields } }) } },
      ]
      for (const value of [held, [held], [{ label: 'l', ...held }], 'text', null]) {
        const flat = [{ type: 'one', props: { it: value } }]
        const deep = [{ type: 'one', props: { rows: [{ it: value }] } }]
        expect(found(flat, own)).toEqual(blockWalk(own, fieldTypes).undeclared(flat))
        expect(found(deep, nested)).toEqual(blockWalk(nested, fieldTypes).undeclared(deep))
      }
    },
  )

  it('holds the fields of the entry itself against the schemas the server checks them with', () => {
    const fields = {
      rows: { type: 'json' },
      period: { type: 'dateRange' },
      hours: { type: 'hours' },
      free: { type: 'json' },
    }
    const schemas = collectionFieldSchemas(
      { events: { kind: 'multi', fields } },
      { events: { fieldOverrides: { rows: { type: 'repeater', options: { fields: cells } } } } },
      fieldTypes,
    )
    const entry = {
      rows: [{ label: 'l', old: 1, target: { type: 'email', email: 'a@example.test', old: 'x' } }],
      period: { from: 1, to: 2, old: 'x' },
      hours: { days: [{ type: 'day', old: 1 }, { type: 'gone' }] },
      free: { any: 1 },
    }
    const shown: StraySchema = {
      blocks: [],
      fieldTypes,
      fields: Object.fromEntries(
        Object.keys(fields).map((name) => [
          name,
          field(name === 'rows' ? 'repeater' : 'json', {
            ...(name === 'rows' ? { options: { fields: cells } } : {}),
            schema: schemas[`events.${name}`],
          }),
        ]),
      ),
    }
    const { values: kept, strays } = withoutStrays(entry, Object.keys(entry), '', shown)
    expect(kept).toEqual({
      rows: [{ label: 'l', target: { type: 'email', email: 'a@example.test' } }],
      period: { from: 1, to: 2 },
      hours: { days: [{ type: 'day' }] },
      free: { any: 1 },
    })
    expect(strays.map(({ pointer, holder }) => [pointer, holder])).toEqual([
      ['/rows/0/old', '/rows/0'],
      ['/rows/0/target/old', '/rows/0/target'],
      ['/period/old', '/period'],
      ['/hours/days/0/old', '/hours'],
      ['/hours/days/1', '/hours'],
    ])
  })
})
