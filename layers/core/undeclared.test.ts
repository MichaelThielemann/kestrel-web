import { describe, expect, it } from 'vitest'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { JSON_DEPTH_LIMIT, nestsTooDeep } from '@michaelthielemann/kestrel-contracts/helpers/json-depth'
import { undeclaredIn, undeclaredLossIn, withoutParts, type DeclaredModel } from './undeclared'

const text: SerializedField = { type: 'text', required: false, unique: false, localized: false }
const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text }, slots: ['main'] }
const model: DeclaredModel = {
  fields: { title: text, link: { schema: { type: 'object', properties: { url: {} }, additionalProperties: false } } },
  blocksField: 'body',
  blocks: [card],
  fieldTypes: {},
}
const cardOf = (id: string, props: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  id,
  type: 'card',
  props,
  ...more,
})

describe('undeclaredLossIn', () => {
  it('counts what a write takes from the blocks and from a field with a schema, empty values included', () => {
    const stored = {
      title: 'T',
      link: { url: '/a', icon: 'x' },
      body: [cardOf('a', { old: '', older: 1 }), { id: 'g', type: 'banner', props: { text: 'x' } }],
    }
    expect(undeclaredLossIn(stored, { title: 'New', link: { url: '/a' }, body: [cardOf('a')] }, model)).toMatchObject({
      total: 4,
      unhidden: 0,
    })
    expect(undeclaredLossIn(stored, { body: [cardOf('a', { older: 1 }), stored.body[1]] }, model)).toMatchObject({
      total: 1,
      places: [{ path: '/body/0/props/old', kind: 'member', name: 'old' }],
    })
  })

  it('finds nothing where the write keeps every part or leaves the field alone', () => {
    const stored = { body: [cardOf('a', { old: 1 })] }
    expect(undeclaredLossIn(stored, { title: 'New' }, model)).toBeNull()
    expect(undeclaredLossIn(stored, { body: [cardOf('a', { old: 1, text: 'b' })] }, model)).toBeNull()
  })

  it('counts a block that comes out of a hidden one whose type is gone as visible', () => {
    const stored = { body: [{ id: 'g', type: 'banner', hidden: true, slots: { main: [cardOf('a')] } }] }
    expect(undeclaredLossIn(stored, { body: [cardOf('a')] }, model)).toMatchObject({ total: 1, unhidden: 1 })
  })
})

const LEVELS_PER_BLOCK = 3

describe('blocks nested as deep as a body may be stored', () => {
  const levels = Math.floor((JSON_DEPTH_LIMIT - 1) / LEVELS_PER_BLOCK)
  const nested = (props: Record<string, unknown>): unknown[] =>
    Array.from({ length: levels }).reduce<unknown[]>(
      (inner, _, at) => [cardOf(String(at), props, { slots: { main: inner } })],
      [],
    )

  it('are read to the innermost one, counted and taken out', () => {
    const body = nested({ old: 1 })
    expect(nestsTooDeep(body)).toBe(false)
    expect(nestsTooDeep([cardOf('x', {}, { slots: { main: body } })])).toBe(true)
    const places = undeclaredIn('body', body, model)
    expect(places).toHaveLength(levels)
    expect(
      withoutParts(
        body,
        places.map(({ path }) => path),
      ),
    ).toEqual(nested({}))
    expect(undeclaredLossIn({ body }, { body: nested({}) }, model)).toMatchObject({ total: levels })
  })
})
