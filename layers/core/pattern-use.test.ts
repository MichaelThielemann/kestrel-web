import { describe, expect, it } from 'vitest'
import { formUsesPatterns } from './pattern-use'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'

const field = (extra: Partial<SerializedField> = {}): SerializedField => ({
  type: 'text',
  required: false,
  unique: false,
  ...extra,
})
const matching = field({ condition: { and: [{ field: 'a' }, { not: { field: 'a', op: { regexp: '^x' } } }] } })
const ruled = field({ options: { rules: ['noEmptyContent', { pattern: '^x', description: 'starts with x' }] } })

describe('formUsesPatterns', () => {
  it('is false for conditions without a regexp and rules without a pattern', () => {
    expect(
      formUsesPatterns({
        a: field({ condition: { field: 'b', is: 'x' } }),
        b: field({ options: { rules: ['email'] } }),
      }),
    ).toBe(false)
  })

  it.each([
    ['a nested regexp condition', matching],
    ['a pattern rule', ruled],
  ])('finds %s in a field, in a repeater row and in a block', (_case, used) => {
    const rows = field({ type: 'repeater', options: { fields: { inner: used } } })
    const block: SerializedBlock = { name: 'hero', fields: { rows } }
    expect(formUsesPatterns({ used })).toBe(true)
    expect(formUsesPatterns({ rows })).toBe(true)
    expect(formUsesPatterns({}, [block])).toBe(true)
  })
})
