import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { joinedRows, type PlacedRemoval } from './removal-rows'

const t = catalogTranslate('en')
const row = (at: number, items = '1 anchor'): PlacedRemoval => ({
  pointer: `/body/0/props/lines/${at}/text`,
  place: `Hours (position 1) › Lines › Row ${at + 1} › Text`,
  items,
})
const block = (at: number): PlacedRemoval => ({
  pointer: `/body/${at}`,
  place: `Card (position ${at + 1})`,
  items: 'Size (1)',
})
const many = <T>(length: number, of: (at: number) => T): T[] => Array.from({ length }, (_, at) => of(at))
const lines = (removals: PlacedRemoval[]) =>
  joinedRows(t, 'en', removals).map(({ place, items }) => `${place}: ${items}`)

describe('joinedRows', () => {
  it('names up to eight rows one by one', () => {
    expect(lines(many(8, row))).toHaveLength(8)
  })

  it('makes one line of more rows that lose the same in the same field', () => {
    expect(lines(many(12, row))).toEqual(['Hours (position 1) › Lines › Rows 1 to 12 › Text: 1 anchor each'])
  })

  it('names the rows left out of the run, and one that loses something else on its own', () => {
    expect(lines([...many(12, row).filter((_, at) => at !== 4 && at !== 10), row(10, '2 anchors')])).toEqual([
      'Hours (position 1) › Lines › Rows 1 to 4, 6 to 10, and 12 › Text: 1 anchor each',
      'Hours (position 1) › Lines › Row 11 › Text: 2 anchors',
    ])
  })

  it('joins rows that lose a value of their own and never blocks', () => {
    const whole = (at: number): PlacedRemoval => ({
      pointer: `/lines/${at}`,
      place: `Lines › Row ${at + 1}`,
      items: 'Size (1)',
    })
    expect(lines(many(9, whole))).toEqual(['Lines › Rows 1 to 9: Size (1) each'])
    expect(lines(many(9, block))).toHaveLength(9)
  })
})
