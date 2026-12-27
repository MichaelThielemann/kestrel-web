import { describe, expect, it } from 'vitest'
import { holdsMember } from './json-members'

const closed = (properties: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  ...extra,
})
const text = { type: 'string' }

const cases: [shape: string, schema: Record<string, unknown>, path: string, held: boolean][] = [
  ['a property', closed({ day: text }), 'day', true],
  ['a member a closed object does not name', closed({ day: text }), 'night', false],
  ['a pattern of property names', closed({}, { patternProperties: { '^day_': text } }), 'day_one', true],
  [
    'a member under a pattern',
    closed({}, { patternProperties: { '^slot': closed({ from: text }) } }),
    'slot1.from',
    true,
  ],
  [
    'a member the schema under a pattern lacks',
    closed({}, { patternProperties: { '^slot': closed({ from: text }) } }),
    'slot1.to',
    false,
  ],
  ['a member behind a reference', { $ref: '#/$defs/slot', $defs: { slot: closed({ from: text }) } }, 'to', false],
  ['a member of every entry of a list', { type: 'array', items: closed({ from: text }) }, 'from', true],
  ['a member of one branch', { anyOf: [closed({ from: text }), closed({ to: text }), { type: 'null' }] }, 'to', true],
  ['a member one of several schemas closes off', { allOf: [{ type: 'object' }, closed({ from: text })] }, 'to', false],
  [
    'a member behind a reference inside a part with an id of its own',
    closed(
      {
        a: closed(
          { b: { $ref: '#/$defs/slot' } },
          { $id: 'https://example.test/a', $defs: { slot: closed({ from: text }) } },
        ),
      },
      { $defs: { slot: closed({ to: text }) } },
    ),
    'a.b.from',
    true,
  ],
  ['a list that holds itself', { type: 'array', items: { $ref: '#' } }, 'from', true],
]

describe('the members a json field can hold', () => {
  it.each(cases)('follows the schema: %s', (_shape, schema, path, held) => {
    expect(holdsMember({ override: undefined, schema }, path)).toBe(held)
  })
})
