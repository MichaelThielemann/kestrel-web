import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValuePair, conflictValueText } from './conflict-values'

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

describe('a date in the conflict dialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('writes a stored date in the site time zone with the precision of its field, not as milliseconds', () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { kestrelTimeZone: 'Europe/Berlin' } }))
    const firstOfDecember = Date.UTC(2026, 10, 30, 23)
    expect(conflictValueText(t, 'en', field('datetime', { precision: 'date' }), firstOfDecember)).toBe('Dec 1, 2026')
    expect(conflictValueText(t, 'en', field('datetime'), Date.UTC(2026, 11, 1, 17, 30))).toBe('Dec 1, 2026, 6:30 PM')
    expect(conflictValueText(t, 'en', { ...field('day'), storageType: 'datetime' }, firstOfDecember)).toBe('Dec 1, 2026, 12:00 AM')
    expect(conflictValuePair(t, 'en', field('datetime', { precision: 'date' }), firstOfDecember, Date.UTC(2026, 11, 1, 23)).mine).toBe('Dec 2, 2026')
  })
})

describe('conflictValuePair', () => {
  it('shows two date ranges as their texts, without naming their parts', () => {
    const pair = conflictValuePair(t, 'en', field('dateRange', { mode: 'time' }), { from: '09:00', to: '17:00' }, { from: '09:00', to: '18:00' })
    expect(pair.difference).toBeNull()
    expect(pair.stored).toMatch(/9:00.*5:00/)
    expect(pair.mine).toMatch(/9:00.*6:00/)
  })

  it('shows short values as they are', () => {
    expect(conflictValuePair(t, 'en', field('text'), 'Theirs', 'Mine')).toEqual({ stored: 'Theirs', mine: 'Mine', difference: null })
  })

  it('shows two long texts from shortly before the place where they part, so they never read alike', () => {
    const shared = 'Same beginning. '.repeat(20)
    const pair = conflictValuePair(t, 'en', field('text'), `${shared}their ending`, `${shared}my ending`)
    expect(pair.stored).not.toBe(pair.mine)
    expect(pair.stored.startsWith('…')).toBe(true)
    expect(pair.stored).toContain('their ending')
    expect(pair.mine).toContain('my ending')
  })

  it('says how many entries of two lists differ and which parts of two objects', () => {
    expect(conflictValuePair(t, 'en', field('repeater'), [{ a: 1 }, { a: 2 }, { a: 3 }], [{ a: 1 }, { a: 5 }, { a: 3 }]).difference).toBe('1 of 3 entries differ')
    expect(conflictValuePair(t, 'en', field('seo'), { title: 'x', description: 'y' }, { title: 'x', description: 'z' }).difference).toBe('Different: Description')
  })
})
