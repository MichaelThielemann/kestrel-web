import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValueText } from './conflict-values'

const t = catalogTranslate('en')
const field = (type: string, options?: SerializedField['options']): SerializedField => ({ type, required: false, unique: false, ...(options ? { options } : {}) })

describe('conflictValueText', () => {
  it('writes text without markup, shortened, and an empty value as empty', () => {
    expect(conflictValueText(t, 'en', field('richtext'), '<p>One &amp; <em>two</em></p>')).toBe('One & two')
    expect(conflictValueText(t, 'en', field('text'), 'x'.repeat(400))).toHaveLength(160)
    expect(conflictValueText(t, 'en', field('text'), '')).toBe('(empty)')
    expect(conflictValueText(t, 'en', field('text'), null)).toBe('(empty)')
  })

  it('names choices by their label, yes or no, and lists by their length', () => {
    const choice = field('choice', { choices: [{ value: 'a', label: { en: 'Apple', de: 'Apfel' } }] })
    expect(conflictValueText(t, 'en', choice, 'a')).toBe('Apple')
    expect(conflictValueText(t, 'en', choice, ['a', 'b'])).toBe('Apple, b')
    expect(conflictValueText(t, 'en', field('boolean'), true)).toBe('Yes')
    expect(conflictValueText(t, 'en', field('repeater'), [{}, {}])).toBe('2 entries')
    expect(conflictValueText(t, 'en', field('repeater'), [{}])).toBe('1 entry')
    expect(conflictValueText(t, 'en', field('seo'), { title: 'x' })).toBe('Changed content')
  })
})
