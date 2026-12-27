import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { blockMarkTexts, quietRowText, quietText } from './row-gaps'

const t = catalogTranslate('en')
const text = (label: string): SerializedField => ({ type: 'text', label, required: true, unique: false })
const fields: Record<string, SerializedField> = {
  heading: text('Heading'),
  items: {
    type: 'repeater',
    label: 'Items',
    required: false,
    unique: false,
    options: { fields: { title: text('Title') } },
  },
}
const required = t('validation.required')

describe('what the mark of a block says', () => {
  it('names the empty places once, the rows included', () => {
    const texts = blockMarkTexts(
      [
        { field: 'heading', message: required },
        { field: 'items', path: ['1', 'title'], message: required },
      ],
      fields,
      t,
      'en',
    )

    expect(texts.name).toBe(t('gaps.empty', { places: `Heading, Items › ${t('gaps.row', { n: 2 })} › Title` }))
    expect(texts.lines).toEqual([texts.name])
  })

  it('keeps other problems as their own lines', () => {
    const texts = blockMarkTexts(
      [{ field: 'heading', message: 'Too long.' }, { message: 'Too long.' }],
      fields,
      t,
      'en',
    )

    expect(texts).toEqual({ name: undefined, lines: ['Too long.'] })
  })
})

describe('what a place says before a save was refused', () => {
  it('calls an empty place required once the content goes live, and any other problem as it is', () => {
    expect(quietText(t, required)).toBe(t('validation.requiredLive'))
    expect(quietText(t, 'Too long.')).toBe('Too long.')
  })

  it('names the empty places of a row first, then each other problem in it and its rows once', () => {
    const row = {
      fields: {
        title: required,
        code: 'Too long.',
        items: { rows: { 0: { fields: { title: 'Too long.', n: 'Too small.' } } } },
      },
    }

    expect(quietRowText(row, { title: text('Title') }, t, 'en')).toBe(
      `${t('gaps.empty_one', { places: 'Title' })} Too long. Too small.`,
    )
    expect(quietRowText(undefined, fields, t, 'en')).toBe('')
  })
})
