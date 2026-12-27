import { describe, expect, it } from 'vitest'
import { groupOptions } from './option-groups'

describe('groupOptions', () => {
  it('keeps a list without groups as one headingless group', () => {
    const options = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ]
    expect(groupOptions(options)).toEqual([{ label: null, options }])
  })

  it('returns nothing for no options', () => {
    expect(groupOptions([])).toEqual([])
  })

  it('lists ungrouped options first and the groups in order of first appearance', () => {
    const result = groupOptions([
      { value: '1', label: 'One', group: 'Own' },
      { value: '2', label: 'Two' },
      { value: '3', label: 'Three', group: 'General' },
      { value: '4', label: 'Four', group: 'Own' },
    ])
    expect(result.map((g) => [g.label, g.options.map((o) => o.value)])).toEqual([
      [null, ['2']],
      ['Own', ['1', '4']],
      ['General', ['3']],
    ])
  })

  it('treats an empty group name as no group', () => {
    expect(groupOptions([{ value: 'x', label: 'X', group: '' }])).toEqual([
      { label: null, options: [{ value: 'x', label: 'X', group: '' }] },
    ])
  })
})
