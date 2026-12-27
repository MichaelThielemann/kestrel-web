import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { fieldsSchema } from '#kestrel-core/block-schema'
import { linkValueSchema } from '#kestrel-core/block-shape'
import { heldStrays, sameStrays, straysBeyond, straysIn, withoutStrays, type StraySchema } from './stray-values'

const field = (type = 'text', rest: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...rest,
})
const rows = (fields: Record<string, SerializedField>) => field('repeater', { options: { fields } })

const lines = { label: field(), parts: rows({ label: field() }) }

const schema: StraySchema = {
  fields: {
    title: field(),
    lines: {
      ...rows(lines),
      schema: { type: ['array', 'null'], items: fieldsSchema(lines, {}, 'lines', 'collection rows') },
    },
    cta: { ...field('link'), schema: linkValueSchema() },
    body: field('json'),
  },
  blocks: [
    {
      name: 'hero',
      fields: {
        heading: field(),
        categories: field('relation'),
        cta: field('link'),
        lines: rows({ label: field(), cta: field('link') }),
      },
      slots: ['default'],
    },
    { name: 'quote', fields: { text: field() } },
  ],
  fieldTypes: {},
}
const taken = (values: Record<string, unknown>, options?: { dropBlocks?: boolean }) =>
  withoutStrays(values, Object.keys(values), 'body', schema, options)

describe('withoutStrays', () => {
  it('takes out the values of a block without a field, at any depth, and names each with its place', () => {
    const body = [
      {
        id: 'a',
        type: 'hero',
        props: { heading: 'x', images: [1], categories: [], lines: [{ label: 'l', old: 'o' }] },
        slots: {
          default: [{ id: 'b', type: 'quote', props: { text: 't', stale: 1 } }],
          side: [{ id: 'c', type: 'quote' }],
        },
      },
    ]
    const { values, strays } = taken({ body })
    expect(values).toEqual({
      body: [
        {
          id: 'a',
          type: 'hero',
          props: { heading: 'x', categories: [], lines: [{ label: 'l' }] },
          slots: { default: [{ id: 'b', type: 'quote', props: { text: 't' } }] },
        },
      ],
    })
    expect(strays).toEqual([
      {
        path: ['body', 0, 'props', 'images'],
        pointer: '/body/0/props/images',
        holder: '/body/0',
        block: 'a',
        at: [],
        within: ['images'],
        name: 'images',
        kind: 'field',
        value: [1],
      },
      {
        path: ['body', 0, 'props', 'lines', 0, 'old'],
        pointer: '/body/0/props/lines/0/old',
        holder: '/body/0/props/lines/0',
        block: 'a',
        at: ['lines', 0],
        within: ['old'],
        name: 'old',
        kind: 'field',
        value: 'o',
      },
      {
        path: ['body', 0, 'slots', 'default', 0, 'props', 'stale'],
        pointer: '/body/0/slots/default/0/props/stale',
        holder: '/body/0/slots/default/0',
        block: 'b',
        at: [],
        within: ['stale'],
        name: 'stale',
        kind: 'field',
        value: 1,
      },
      {
        path: ['body', 0, 'slots', 'side'],
        pointer: '/body/0/slots/side',
        holder: '/body/0',
        block: 'a',
        at: [],
        within: ['side'],
        name: 'side',
        kind: 'slot',
        value: [{ id: 'c', type: 'quote' }],
      },
    ])
  })

  it('takes out what the block itself and the value of a field hold beside what they know', () => {
    const body = [
      {
        id: 'a',
        type: 'hero',
        width: 'wide',
        props: {
          cta: { type: 'external', url: '/a', icon: 'arrow' },
          lines: [{ cta: { type: 'email', email: 'a@example.test', icon: 'mail' } }],
        },
      },
    ]
    const { values, strays } = taken({ body, cta: { type: 'external', url: '/b', icon: 'arrow' } })
    expect(values).toEqual({
      body: [
        {
          id: 'a',
          type: 'hero',
          props: { cta: { type: 'external', url: '/a' }, lines: [{ cta: { type: 'email', email: 'a@example.test' } }] },
        },
      ],
      cta: { type: 'external', url: '/b' },
    })
    expect(strays.map(({ pointer, holder, block, at }) => [pointer, holder, block, at])).toEqual([
      ['/body/0/width', '/body/0', 'a', []],
      ['/body/0/props/cta/icon', '/body/0/props/cta', 'a', ['cta']],
      ['/body/0/props/lines/0/cta/icon', '/body/0/props/lines/0/cta', 'a', ['lines', 0, 'cta']],
      ['/cta/icon', '/cta', null, ['cta']],
    ])
  })

  it('takes out the values of rows of the entry itself, also of rows in rows', () => {
    const { values, strays } = taken({ lines: [{ label: 'l', 'a/b': 1, parts: [{ label: 'p', old: true }] }] })
    expect(values).toEqual({ lines: [{ label: 'l', parts: [{ label: 'p' }] }] })
    expect(strays.map(({ pointer, holder, block }) => [pointer, holder, block])).toEqual([
      ['/lines/0/a~1b', '/lines/0', null],
      ['/lines/0/parts/0/old', '/lines/0/parts/0', null],
    ])
  })

  it('names a block whose type is gone and leaves it as it is, or leaves it out where that is asked for', () => {
    const legacy = { id: 'c', type: 'legacy', props: { any: 1 } }
    const body = [{ id: 'a', type: 'hero', props: { heading: 'x' }, slots: { default: [legacy] } }, legacy]
    expect(taken({ body })).toEqual({
      values: { body },
      strays: [
        expect.objectContaining({ pointer: '/body/0/slots/default/0', kind: 'type', name: 'legacy' }),
        expect.objectContaining({ pointer: '/body/1', kind: 'type', name: 'legacy' }),
      ],
    })
    expect(taken({ body }, { dropBlocks: true }).values).toEqual({
      body: [{ id: 'a', type: 'hero', props: { heading: 'x' }, slots: { default: [] } }],
    })
  })

  it('takes out a value that holds nothing without naming it', () => {
    const { values, strays } = taken({
      body: [{ id: 'a', type: 'quote', props: { text: 't', a: '', b: [], c: null, d: { e: [''] } } }],
    })
    expect(values).toEqual({ body: [{ id: 'a', type: 'quote', props: { text: 't' } }] })
    expect(strays).toEqual([])
  })

  it('names a value that is false or zero', () => {
    expect(
      taken({ body: [{ id: 'a', type: 'quote', props: { shown: false, size: 0 } }] }).strays.map(({ name }) => name),
    ).toEqual(['shown', 'size'])
  })

  it('hands back the same values where nothing goes', () => {
    const values = {
      title: 't',
      lines: [{ label: 'l' }],
      body: [{ id: 'a', type: 'hero', props: { heading: 'x' }, slots: { default: [] } }],
    }
    const taken = withoutStrays(values, ['lines', 'body'], 'body', schema).values
    expect(Object.keys(taken)).toEqual(['lines', 'body'])
    expect(taken.lines).toBe(values.lines)
    expect(taken.body).toBe(values.body)
  })

  it('passes values through that are no list', () => {
    expect(taken({ body: null, lines: 'x', title: 't' })).toEqual({
      values: { body: null, lines: 'x', title: 't' },
      strays: [],
    })
  })
})

describe('withoutStrays and names every object has', () => {
  it('does not take one of them for a field', () => {
    expect(
      taken({ body: [{ id: 'a', type: 'quote', props: { constructor: 'x' } }] }).strays.map(({ name, value }) => [
        name,
        value,
      ]),
    ).toEqual([['constructor', 'x']])
  })
})

describe('straysBeyond', () => {
  const quote = (id: string, props: Record<string, unknown>) => ({ id, type: 'quote', props })
  const held = (...body: unknown[]) => straysIn({ body }, ['body'], 'body', schema)

  it('knows a part again wherever its block has moved to, and takes one with another value for another part', () => {
    const before = held(quote('a', { stale: 1 }), quote('b', { stale: 2 }))
    expect(sameStrays(before, held(quote('b', { stale: 2 }), quote('a', { stale: 1 })))).toBe(true)
    expect(
      straysBeyond(before, held(quote('b', { stale: 3 }), quote('a', { stale: 1 }))).map(({ value }) => value),
    ).toEqual([2])
  })

  it('counts equal parts of rows one by one', () => {
    const rowsOf = (...old: string[]) =>
      held({ id: 'a', type: 'hero', props: { lines: old.map((value) => ({ old: value })) } })
    expect(straysBeyond(rowsOf('x', 'x', 'y'), rowsOf('x'))).toHaveLength(2)
  })

  it('reads blocks nested as deep as a body may be stored', () => {
    const nested = (props: Record<string, unknown>) =>
      Array.from({ length: 170 }).reduce<unknown[]>(
        (inner, _, at) => [{ id: String(at), type: 'hero', props, slots: { default: inner } }],
        [],
      )
    const { values, strays } = taken({ body: nested({ stale: 1 }) })
    expect(values).toEqual({ body: nested({}) })
    expect(strays).toHaveLength(170)
    expect(straysBeyond(strays, held(...nested({ stale: 1 })))).toEqual([])
  })
})

describe('heldStrays', () => {
  const { strays } = taken({ cta: { type: 'external', url: '/b', icon: 'arrow' } })

  it('hands a value over without its strays and puts them back into the changed one', () => {
    const held = heldStrays(strays)
    expect(held.without({ type: 'external', url: '/b', icon: 'arrow' })).toEqual({ type: 'external', url: '/b' })
    expect(held.onto({ type: 'external', url: '/c' })).toEqual({ type: 'external', url: '/c', icon: 'arrow' })
    expect(held.onto(null)).toBeNull()
  })

  it('leaves a value without strays the same one', () => {
    const value = { type: 'external', url: '/b' }
    expect(heldStrays([]).without(value)).toBe(value)
    expect(heldStrays([]).onto(value)).toBe(value)
  })
})
