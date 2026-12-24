import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { blockMarkTexts } from './row-gaps'

const t = catalogTranslate('en')
const text = (label: string): SerializedField => ({ type: 'text', label, required: true, unique: false })
const fields: Record<string, SerializedField> = {
  heading: text('Heading'),
  items: { type: 'repeater', label: 'Items', required: false, unique: false, options: { fields: { title: text('Title') } } },
}
const required = t('validation.required')

describe('what the mark of a block says', () => {
  it('names the empty places once, the rows included', () => {
    const texts = blockMarkTexts([{ field: 'heading', message: required }, { field: 'items', path: ['1', 'title'], message: required }], fields, t, 'en')

    expect(texts.name).toBe(t('gaps.empty', { places: `Heading, Items › ${t('gaps.row', { n: 2 })} › Title` }))
    expect(texts.lines).toEqual([texts.name])
  })

  it('keeps other problems as their own lines', () => {
    const texts = blockMarkTexts([{ field: 'heading', message: 'Too long.' }, { message: 'Too long.' }], fields, t, 'en')

    expect(texts).toEqual({ name: undefined, lines: ['Too long.'] })
  })
})
