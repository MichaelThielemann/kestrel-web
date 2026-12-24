import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { nestedGaps } from './gap-marks'

const t = catalogTranslate('en')
const field = (type: string, over: Partial<SerializedField> = {}): SerializedField => ({ type, required: true, unique: false, localized: false, ...over })
const rowFields = { when: field('dateRange'), from: field('text'), to: field('text') }
const form = {
  fields: { body: field('blocks', { required: false }), dates: field('repeater', { required: false, options: { fields: rowFields } }) },
  blocks: boundaryCast<SerializedBlock[]>([{ name: 'event', fields: rowFields }], 'json'),
  blocksField: 'body',
}
const marked = (row: Record<string, unknown>) => {
  const body = [{ id: 'b1', type: 'event', props: row }]
  return nestedGaps(form, { body, dates: [row] }, body, t, 'en')
}
const required = t('validation.required')
const both = t('validation.dateRangeBothEnds')

describe('the marks of empty required places', () => {
  it('stand on a range in a row or block as a whole', () => {
    const marks = marked({ when: { from: null, to: null }, from: 'a', to: 'b' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { when: required } } })
    expect(marks.blocks.get('b1')).toEqual([{ field: 'when', message: required }])
  })

  it('ask for both ends of a range that has one', () => {
    const marks = marked({ when: { from: '2026-01-01', to: null }, from: 'a', to: 'b' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { when: both } } })
    expect(marks.blocks.get('b1')).toEqual([{ field: 'when', message: both }])
  })

  it('read a field named after an end as the field it is', () => {
    const marks = marked({ when: { from: '2026-01-01', to: '2026-01-02' }, from: '', to: '' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { from: required, to: required } } })
    expect(marks.blocks.get('b1')).toEqual([{ field: 'from', message: required }, { field: 'to', message: required }])
  })
})
