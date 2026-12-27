import { describe, expect, it } from 'vitest'
import { boundConflictProblems } from './bound-conflicts'

const collections = {
  talks: { fields: { title: 'text', score: { type: 'number' }, rows: { type: 'json' }, tint: { type: 'swatch' } } },
}
const found = (fieldOverrides: Record<string, unknown>) =>
  boundConflictProblems(collections, { talks: { fieldOverrides } })

describe('bounds of a collection field override that exclude each other', () => {
  it('are refused naming the collection, the field, the cause and the way out', () => {
    expect(
      found({ score: { options: { min: 5, max: 3 } }, title: { options: { minLength: 9, maxLength: 4 } } }),
    ).toEqual([
      {
        code: 'preset/field-bounds-conflict',
        message: 'preset: collectionsUi "talks" field "score": `min` 5 is above `max` 3, so no value fits both',
        hint: 'lower `min` or raise `max`',
      },
      {
        code: 'preset/field-bounds-conflict',
        message:
          'preset: collectionsUi "talks" field "title": `minLength` 9 is above `maxLength` 4, so no value fits both',
        hint: 'lower `minLength` or raise `maxLength`',
      },
    ])
    expect(found({ score: { options: { integer: true, decimals: 2 } } })[0]).toMatchObject({
      message:
        'preset: collectionsUi "talks" field "score": `integer: true` takes no decimal places, and `decimals` allows 2',
      hint: 'drop `integer` or `decimals`',
    })
  })

  it('are refused in the rows of a repeater, naming the row field', () => {
    const rows = {
      type: 'repeater',
      options: {
        fields: {
          steps: { type: 'repeater', options: { fields: { size: { type: 'number', options: { decimals: 1.5 } } } } },
        },
      },
    }
    expect(found({ rows })).toEqual([
      {
        code: 'preset/field-bounds-conflict',
        message:
          'preset: collectionsUi "talks" field "rows.steps.size": `decimals` 1.5 is no whole number from 0 to 100',
        hint: 'set `decimals` to the number of decimal places the field takes',
      },
    ])
  })

  it('are none for bounds that fit, a declared field type and an override without options', () => {
    expect(
      found({
        score: { options: { min: 1, max: 3 } },
        tint: { options: { min: 5, max: 3 } },
        title: { label: 'Title' },
        gone: { options: { min: 5, max: 3 } },
        rows: null,
      }),
    ).toEqual([])
    expect(boundConflictProblems(collections, undefined)).toEqual([])
  })
})
