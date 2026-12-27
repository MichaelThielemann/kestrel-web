import { describe, expect, it } from 'vitest'
import { readNumberText, roundsJsonNumbers, writeNumberText } from './number-text'

const value = (n: number) => ({ value: n })
const nothing = { value: null }
const unreadable = { problem: 'unreadable' }

describe('a number typed into the admin', () => {
  it.each<[string, unknown, unknown]>([
    ['1234', value(1234), value(1234)],
    ['1234,5', value(1234.5), value(1234.5)],
    ['1234.5', value(1234.5), value(1234.5)],
    ['1.234', value(1234), value(1.234)],
    ['1,234', value(1.234), value(1234)],
    ['1.234,5', value(1234.5), unreadable],
    ['1,234.5', unreadable, value(1234.5)],
    ['1.234.567', value(1234567), unreadable],
    ['1,234,567', unreadable, value(1234567)],
    ['1,5', value(1.5), value(1.5)],
    ['1.5', value(1.5), value(1.5)],
    ['0.234', value(0.234), value(0.234)],
    ['0,234', value(0.234), value(0.234)],
    ['1234.567', value(1234.567), value(1234.567)],
    ['1 234 567', value(1234567), value(1234567)],
    ['1\u00a0234', value(1234), value(1234)],
    ['1\u202f234', value(1234), value(1234)],
    ['1\u2009234', value(1234), value(1234)],
    ["1'234'567", value(1234567), value(1234567)],
    ['1’234', value(1234), value(1234)],
    ['1 234,5', value(1234.5), value(1234.5)],
    ['1 234.5', value(1234.5), value(1234.5)],
    ['1.234.5', unreadable, unreadable],
    ['1.23.456', unreadable, unreadable],
    ["1 234'567", unreadable, unreadable],
    ['1 23', unreadable, unreadable],
    ['+5', value(5), value(5)],
    ['-5', value(-5), value(-5)],
    ['−5', value(-5), value(-5)],
    ['1e5', value(100000), value(100000)],
    ['1E+2', value(100), value(100)],
    ['  42  ', value(42), value(42)],
    [',5', value(0.5), unreadable],
    ['5,', value(5), unreadable],
    ['.5', unreadable, value(0.5)],
    ['5.', unreadable, value(5)],
    ['-0', value(0), value(0)],
    ['007', value(7), value(7)],
    ['', nothing, nothing],
    ['   ', nothing, nothing],
  ])('is read from %o', (text, german, english) => {
    expect(readNumberText(text, 'de')).toEqual(german)
    expect(readNumberText(text, 'en')).toEqual(english)
  })

  it.each([
    'abc',
    '12e',
    'e5',
    '-',
    '+',
    '--5',
    '5 px',
    '5%',
    '1,2,3',
    ',',
    '.',
    '1e5,5',
    '１２',
    'Infinity',
    'NaN',
    '0x10',
  ])('cannot be read from %o', (text) => {
    expect(readNumberText(text, 'de')).toEqual(unreadable)
    expect(readNumberText(text, 'en')).toEqual(unreadable)
  })

  it.each(['12345678901234567890', '9007199254740992', '-9007199254740993', '1e400', '1e21'])(
    'is too large to be stored as typed: %o',
    (text) => {
      expect(readNumberText(text, 'en')).toEqual({ problem: 'tooLarge' })
    },
  )

  it.each(['0.12345678901234567890', '1.00000000000000000001', '1e-400'])(
    'has more digits than can be stored: %o',
    (text) => {
      expect(readNumberText(text, 'en')).toEqual({ problem: 'tooPrecise' })
    },
  )

  it.each(['9007199254740991', '0.1', '0.30000000000000004', '1.50000', '100.0', '1e-7'])(
    'keeps every digit of %o',
    (text) => {
      expect(readNumberText(text, 'en')).toEqual(value(Number(text)))
    },
  )

  it.each<[number, string, string]>([
    [1234.5, '1234,5', '1234.5'],
    [-1000000, '-1000000', '-1000000'],
    [0.1, '0,1', '0.1'],
    [0, '0', '0'],
    [1e-25, '1e-25', '1e-25'],
  ])('is written without grouping: %o', (n, german, english) => {
    expect(writeNumberText(n, 'de')).toBe(german)
    expect(writeNumberText(n, 'en')).toBe(english)
    expect(readNumberText(german, 'de')).toEqual(value(n))
  })

  it('writes nothing for no value', () => {
    expect(writeNumberText(null, 'de')).toBe('')
    expect(writeNumberText(undefined, 'de')).toBe('')
  })
})

describe('numbers in a JSON text', () => {
  it.each(['{ "id": 12345678901234567890 }', '[0.12345678901234567890]', '[1e400]'])(
    'would be rounded in %s',
    (json) => {
      expect(roundsJsonNumbers(json)).toBe(true)
    },
  )

  it.each([
    '{ "id": "12345678901234567890" }',
    '{ "a": "say \\"9007199254740993\\"", "b": 1.50 }',
    '[1e300, -0.0, 9007199254740992]',
  ])('are kept in %s', (json) => {
    expect(roundsJsonNumbers(json)).toBe(false)
  })
})
