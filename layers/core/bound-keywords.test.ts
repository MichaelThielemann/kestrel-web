import { describe, expect, it } from 'vitest'
import { boundConflict, boundConflicts, itemBound, lengthBound, takesWholeNumbers, valueBound } from './bound-keywords'

describe('bound helpers', () => {
  it('take only the numbers a bound can be', () => {
    expect([itemBound(3), itemBound(0), itemBound(1.5), itemBound('3')]).toEqual([3, undefined, undefined, undefined])
    expect([lengthBound(0), lengthBound(-1), lengthBound(2.5)]).toEqual([0, undefined, undefined])
    expect([valueBound(-4.5), valueBound(Number.NaN), valueBound(Infinity), valueBound('1')]).toEqual([
      -4.5,
      undefined,
      undefined,
      undefined,
    ])
  })

  it('takes whole numbers unless integer: false or decimal places are declared', () => {
    expect(
      [undefined, {}, { integer: true }, { decimals: 0 }, { integer: false, decimals: 0 }].map(takesWholeNumbers),
    ).toEqual([true, true, true, true, true])
    expect([{ integer: false }, { decimals: 2 }, { integer: false, decimals: 2 }].map(takesWholeNumbers)).toEqual([
      false,
      false,
      false,
    ])
  })
})

describe('boundConflict', () => {
  it.each([
    ['number', { min: 5, max: 3 }, '`min` 5 is above `max` 3, so no value fits both'],
    ['text', { minLength: 9, maxLength: 4 }, '`minLength` 9 is above `maxLength` 4, so no value fits both'],
    ['repeater', { min: 4, max: 2 }, '`min` 4 is above `max` 2, so no value fits both'],
    ['media', { multiple: true, min: 4, max: 2 }, '`min` 4 is above `max` 2, so no value fits both'],
    ['choice', { multiple: true, min: 4, max: 2 }, '`min` 4 is above `max` 2, so no value fits both'],
    ['relation', { min: 4, max: 2 }, '`min` 4 is above `max` 2, so no value fits both'],
    ['number', { integer: true, decimals: 2 }, '`integer: true` takes no decimal places, and `decimals` allows 2'],
    ['number', { decimals: 1.5 }, '`decimals` 1.5 is no whole number from 0 to 100'],
    ['number', { decimals: 101 }, '`decimals` 101 is no whole number from 0 to 100'],
  ])('names the conflict in a %s with %j', (type, options, cause) => {
    expect(boundConflict(type, options)?.cause).toBe(cause)
    expect(boundConflict(type, options)?.hint).not.toBe('')
  })

  it.each([
    ['number', { min: 3, max: 3 }],
    ['number', { integer: true, decimals: 0 }],
    ['number', { integer: false, decimals: 2 }],
    ['text', { minLength: 4, maxLength: 4 }],
    ['repeater', { min: 2, max: 2 }],
    ['card', { min: 4, max: 2 }],
    ['text', undefined],
  ])('finds none in a %s with %j', (type, options) => {
    expect(boundConflict(type, options)).toBeUndefined()
  })

  it('finds the conflict of a row field at any depth, with its path', () => {
    const fields = {
      size: { type: 'number', options: { min: 2, max: 1 } },
      steps: {
        type: 'repeater',
        options: { min: 3, max: 2, fields: { note: { type: 'text', options: { minLength: 2, maxLength: 1 } } } },
      },
      broken: null,
    }
    expect(boundConflicts('repeater', { fields }, 'rows').map(({ path }) => path)).toEqual([
      'rows.size',
      'rows.steps',
      'rows.steps.note',
    ])
  })
})
