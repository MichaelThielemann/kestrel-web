import { describe, expect, it } from 'vitest'
import { storedChoices } from './stored-choices'

const choices = [
  { label: 'Red', value: 'red' },
  { label: 'Green', value: 'green' },
]
const read = (value: unknown, multiple = true) =>
  storedChoices(value, choices, multiple, (entry) => JSON.stringify(entry))
const shown = (value: unknown, multiple = true) => read(value, multiple).map(({ label, gone }) => [label, gone])

describe('storedChoices', () => {
  it('reads a list in its stored order, each value once, and tells which are no choices', () => {
    expect(read(['green', 'fax', 'red', 'fax', 'red'])).toEqual([
      { key: 'green', label: 'Green', value: 'green', gone: false },
      { key: 'fax', label: '"fax"', value: 'fax', gone: true },
      { key: 'red', label: 'Red', value: 'red', gone: false },
    ])
  })

  it('holds nothing where nothing is chosen', () => {
    for (const value of [null, undefined, []]) expect(read(value)).toEqual([])
    for (const value of [null, undefined]) expect(read(value, false)).toEqual([])
    expect(storedChoices('', [{ label: 'None', value: '' }], false, String)).toEqual([])
  })

  it('takes a value of another form for one that is no choice, also where its text is one', () => {
    for (const value of ['red', '', 3, true, {}]) expect(shown(value)).toEqual([[JSON.stringify(value), true]])
    for (const value of ['', 3, true, {}, ['red'], []])
      expect(shown(value, false)).toEqual([[JSON.stringify(value), true]])
    expect(shown(['red', 3, null, ['red']])).toEqual([
      ['Red', false],
      ['3', true],
      ['null', true],
      ['["red"]', true],
    ])
  })

  it('gives every value a key of its own that no choice has', () => {
    const keys = read(['3', 3, '', null, { a: 1 }, { a: 2 }]).map((one) => one.key)
    expect(new Set(keys).size).toBe(6)
    expect(keys.every((key) => key !== '')).toBe(true)
  })

  it('takes the empty text for a choice where it is one', () => {
    expect(storedChoices([''], [{ label: 'None', value: '' }], true, String)).toEqual([
      { key: '', label: 'None', value: '', gone: false },
    ])
  })
})
