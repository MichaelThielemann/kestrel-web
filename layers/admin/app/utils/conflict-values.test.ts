import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValuePair, conflictValueText } from './conflict-values'

const t = catalogTranslate('en')
const field = (type: string, options?: SerializedField['options']): SerializedField => ({ type, required: false, unique: false, ...(options ? { options } : {}) })

describe('conflictValueText', () => {
  it('writes text without markup, shortened, and an empty value as empty', () => {
    expect(conflictValueText(t, 'en', field('richtext'), '<p>One &amp; <em>two</em></p>')).toBe('One & two')
    expect(conflictValueText(t, 'en', field('richtext'), '<p>it&#39;s written &amp;lt;so&amp;gt;</p>')).toBe("it's written &lt;so&gt;")
    expect(conflictValueText(t, 'en', field('text'), 'x'.repeat(400))).toHaveLength(160)
    expect(conflictValueText(t, 'en', field('text'), '')).toBe('(empty)')
    expect(conflictValueText(t, 'en', field('text'), null)).toBe('(empty)')
  })

  it('names choices by their label, yes or no, and lists by their length', () => {
    const choice = field('choice', { choices: [{ value: 'a', label: { en: 'Apple', de: 'Apfel' } }] })
    expect(conflictValueText(t, 'en', choice, 'a')).toBe('Apple')
    expect(conflictValueText(t, 'en', choice, ['a', 'b'])).toBe('Apple, b')
    expect(conflictValueText(t, 'en', field('boolean'), true)).toBe('Yes')
    expect(conflictValueText(t, 'en', field('repeater'), [{}, {}])).toBe('2 rows')
    expect(conflictValueText(t, 'en', field('repeater'), [{}])).toBe('1 row')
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
    expect(conflictValuePair(t, 'en', field('text'), 'Theirs', 'Mine')).toEqual({ stored: 'Theirs', mine: 'Mine', difference: null, items: [] })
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
    expect(conflictValuePair(t, 'en', field('repeater'), [{ a: 1 }, { a: 2 }, { a: 3 }], [{ a: 1 }, { a: 5 }, { a: 3 }]).difference).toBe('1 of 3 rows differ')
    expect(conflictValuePair(t, 'en', field('seo'), { title: 'x', description: 'y' }, { title: 'x', description: 'z' }).difference).toBe('Different: Description')
  })

  it('shows both versions of each differing entry of a list, its parts by their labels', () => {
    const rules = field('repeater', {
      fields: {
        from: { type: 'text', required: true, unique: false, label: { en: 'From' } },
        to: { type: 'text', required: true, unique: false, label: { en: 'To' } },
        status: { type: 'choice', required: true, unique: false, label: { en: 'Status' }, options: { choices: [{ value: '301', label: { en: '301 – permanent' } }, { value: '302', label: { en: '302 – temporary' } }] } },
      },
    })
    const stored = [{ from: '/a', to: '/b', status: '301' }, { from: '/old', to: '/new', status: '301', _key: 'r2' }]
    const mine = [{ from: '/a', to: '/b', status: '301' }, { from: '/old', to: '/newer', status: '302' }, { from: '/x', to: '/y', status: '301' }]
    expect(conflictValuePair(t, 'en', rules, stored, mine).items).toEqual([
      { label: 'Row 2', stored: 'From: /old; To: /new; Status: 301 – permanent', mine: 'From: /old; To: /newer; Status: 302 – temporary' },
      { label: 'Row 3', stored: '(not present)', mine: 'From: /x; To: /y; Status: 301 – permanent' },
    ])
  })

  it('counts no entry and no part whose texts are only empty in another way', () => {
    const rows = field('repeater', { fields: { from: field('text'), to: field('text') } })
    const pair = conflictValuePair(t, 'en', rows, [{ from: '/a', to: null }, { from: '/b' }, { from: null }], [{ from: '/a', to: '' }, { from: '/c', to: '' }])
    expect(pair.difference).toBe('2 of 3 rows differ')
    expect(pair.items.map((item) => item.label)).toEqual(['Row 2', 'Row 3'])
    expect(conflictValuePair(t, 'en', field('json'), { title: null, description: 'y' }, { title: '', description: 'z' }).difference).toBe('Different: Description')
    expect(conflictValuePair(t, 'en', field('json'), { title: null }, { title: '' }).difference).toBe('Different: Title')
  })

  it('shows at most five differing entries', () => {
    const pair = conflictValuePair(t, 'en', field('repeater'), Array.from({ length: 8 }, (_, i) => ({ a: i })), Array.from({ length: 8 }, (_, i) => ({ a: i + 1 })))
    expect(pair.items.map((item) => item.label)).toEqual(['Row 1', 'Row 2', 'Row 3', 'Row 4', 'Row 5'])
    expect(pair.difference).toBe('8 of 8 rows differ')
    expect(pair.items[0]).toEqual({ label: 'Row 1', stored: 'Changed content', mine: 'Changed content' })
  })
})
