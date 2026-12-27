import { describe, expect, it } from 'vitest'
import { blockConditionProblems, blockSchema } from './block-schema'
import { boundaryCast } from './app/utils/cast'
import type { Condition, SerializedBlock } from './app/types/kestrel'

describe('a required block field with a condition', () => {
  it('refuses at build time a condition the schema cannot state, naming the block and the field', () => {
    const build = (condition: Condition) => () =>
      blockSchema([{ name: 'teaser', fields: { url: { type: 'text', required: true, unique: false, condition } } }])
    expect(build({ field: 'a', op: { gt: 'm' } })).toThrow(
      /Block "teaser": the required field "url" cannot be checked by the server, because its condition compares "a" with gt to a string/,
    )
    expect(build({ field: '../a' })).toThrow(/refers to "\.\.\/a", which is not a field beside it/)
    expect(build({ field: 'a', op: { regexp: '(?<' } })).toThrow(
      /Block "teaser": the field "url" cannot be shown, because its condition matches "a" against \/\(\?<\/, which is not a valid pattern with the u flag/,
    )
  })

  it('refuses at build time a pattern that is not valid with the u flag on an optional field too, also inside a repeater and a combined condition', () => {
    const optional = (condition: Condition) => () =>
      blockSchema([{ name: 'teaser', fields: { url: { type: 'text', required: false, unique: false, condition } } }])
    expect(optional({ field: 'a', op: { regexp: '^a\\-b$' } })).toThrow(
      /Block "teaser": the field "url" cannot be shown, because its condition matches "a" against \/\^a\\-b\$\/, which is not a valid pattern with the u flag/,
    )
    expect(
      optional({
        not: {
          or: [
            { field: 'a', is: 'x' },
            { field: 'b', op: { regexp: '\\-' } },
          ],
        },
      }),
    ).toThrow(/the field "url" cannot be shown/)
    expect(optional({ field: 'a', op: { regexp: '^a-b$' } })).not.toThrow()
    const nested = () =>
      blockSchema([
        {
          name: 'list',
          fields: {
            rows: {
              type: 'repeater',
              required: false,
              unique: false,
              options: {
                fields: {
                  url: {
                    type: 'text',
                    required: false,
                    unique: false,
                    condition: { field: './a', op: { regexp: '\\-' } },
                  },
                },
              },
            },
          },
        },
      ])
    expect(nested).toThrow(/Block "list", field "rows": the field "url" cannot be shown/)
  })

  it('leaves a condition on an optional field out of the schema', () => {
    expect(() =>
      blockSchema([
        {
          name: 'teaser',
          fields: { url: { type: 'text', required: false, unique: false, condition: { field: 'a', op: { gt: 'm' } } } },
        },
      ]),
    ).not.toThrow()
  })
})

describe('a block field condition the admin cannot evaluate', () => {
  const teaser = (condition: unknown, required = false): SerializedBlock[] => [
    {
      name: 'teaser',
      fields: { url: { type: 'text', required, unique: false, condition: boundaryCast<Condition>(condition, 'json') } },
    },
  ]

  it('refuses at build time a condition that is not of the condition shape, naming the block and the field', () => {
    expect(() => blockSchema(teaser({ and: 'x' }))).toThrow(
      /Block "teaser": the field "url" cannot be shown, because its condition is not one the admin can evaluate: "and" of its condition does not hold a list of conditions\. Write it as/,
    )
    expect(() => blockSchema(teaser({ is: 'x' }))).toThrow(/a rule of its condition names no "field"/)
    expect(() => blockSchema(teaser({ field: 'a', op: 'gt' }, true))).toThrow(
      /"op" of its condition on "a" is not an object/,
    )
  })

  it('reports a problem exactly when the build refuses the blocks', () => {
    const cases: unknown[] = [
      { field: 'a' },
      { field: 'a', is: 'x' },
      { field: 'a', op: { regexp: '^a-b$' } },
      { field: 'a', op: { regexp: '^a\\-b$' } },
      { field: 'a', op: { gt: 'm' } },
      { field: '../a' },
      { and: 'x' },
      { or: [{ field: 'a', is: 1 }, { not: { field: 'b', op: { regexp: '(?<' } } }] },
      { not: { field: 'a', op: { lt: 3 } } },
      'a',
    ]
    for (const condition of cases) {
      for (const required of [false, true]) {
        const blocks = teaser(condition, required)
        let refused = false
        try {
          blockSchema(blocks)
        } catch {
          refused = true
        }
        expect({ condition, required, refused: blockConditionProblems(blocks).length > 0 }).toEqual({
          condition,
          required,
          refused,
        })
      }
    }
  })
})
