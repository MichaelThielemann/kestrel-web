import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValuePair, conflictValueText } from './conflict-values'
import type { ValueNames } from './value-names'

const t = catalogTranslate('en')
const field = (type: string, options?: SerializedField['options']): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...(options ? { options } : {}),
})

describe('conflictValueText', () => {
  it('writes text without markup, shortened, and an empty value as empty', () => {
    expect(conflictValueText(t, 'en', field('richtext'), '<p>One &amp; <em>two</em></p>')).toBe('One & two')
    expect(conflictValueText(t, 'en', field('richtext'), '<p>it&#39;s written &amp;lt;so&amp;gt;</p>')).toBe(
      "it's written &lt;so&gt;",
    )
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
    expect(conflictValueText(t, 'en', { ...field('day'), storageType: 'datetime' }, firstOfDecember)).toBe(
      'Dec 1, 2026, 12:00 AM',
    )
    expect(
      conflictValuePair(t, 'en', field('datetime', { precision: 'date' }), firstOfDecember, Date.UTC(2026, 11, 1, 23))
        .mine,
    ).toBe('Dec 2, 2026')
  })
})

describe('conflictValuePair', () => {
  it('shows two date ranges as their texts, without naming their parts', () => {
    const pair = conflictValuePair(
      t,
      'en',
      field('dateRange', { mode: 'time' }),
      { from: '09:00', to: '17:00' },
      { from: '09:00', to: '18:00' },
    )
    expect(pair.difference).toBeNull()
    expect(pair.stored).toMatch(/9:00.*5:00/)
    expect(pair.mine).toMatch(/9:00.*6:00/)
  })

  it('shows short values as they are', () => {
    expect(conflictValuePair(t, 'en', field('text'), 'Theirs', 'Mine')).toEqual({
      stored: 'Theirs',
      mine: 'Mine',
      difference: null,
      items: [],
    })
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
    expect(
      conflictValuePair(t, 'en', field('repeater'), [{ a: 1 }, { a: 2 }, { a: 3 }], [{ a: 1 }, { a: 5 }, { a: 3 }])
        .difference,
    ).toBe('1 of 3 rows differ')
    expect(
      conflictValuePair(t, 'en', field('seo'), { title: 'x', description: 'y' }, { title: 'x', description: 'z' })
        .difference,
    ).toBe('Description')
  })

  it('shows both versions of each differing entry of a list, its parts by their labels', () => {
    const rules = field('repeater', {
      fields: {
        from: { type: 'text', required: true, unique: false, label: { en: 'From' } },
        to: { type: 'text', required: true, unique: false, label: { en: 'To' } },
        status: {
          type: 'choice',
          required: true,
          unique: false,
          label: { en: 'Status' },
          options: {
            choices: [
              { value: '301', label: { en: '301 – permanent' } },
              { value: '302', label: { en: '302 – temporary' } },
            ],
          },
        },
      },
    })
    const stored = [
      { from: '/a', to: '/b', status: '301' },
      { from: '/old', to: '/new', status: '301', _key: 'r2' },
    ]
    const mine = [
      { from: '/a', to: '/b', status: '301' },
      { from: '/old', to: '/newer', status: '302' },
      { from: '/x', to: '/y', status: '301' },
    ]
    expect(conflictValuePair(t, 'en', rules, stored, mine).items).toEqual([
      {
        label: 'Row 2',
        stored: 'From: /old\nTo: /new\nStatus: 301 – permanent',
        mine: 'From: /old\nTo: /newer\nStatus: 302 – temporary',
      },
      { label: 'Row 3', stored: '(not present)', mine: 'From: /x\nTo: /y\nStatus: 301 – permanent' },
    ])
  })

  it('counts no entry and no part whose texts are only empty in another way', () => {
    const rows = field('repeater', { fields: { from: field('text'), to: field('text') } })
    const pair = conflictValuePair(
      t,
      'en',
      rows,
      [{ from: '/a', to: null }, { from: '/b' }, { from: null }],
      [
        { from: '/a', to: '' },
        { from: '/c', to: '' },
      ],
    )
    expect(pair.difference).toBe('2 of 3 rows differ')
    expect(pair.items.map((item) => item.label)).toEqual(['Row 2', 'Row 3'])
    expect(
      conflictValuePair(t, 'en', field('json'), { title: null, description: 'y' }, { title: '', description: 'z' })
        .difference,
    ).toBe('Description')
    expect(conflictValuePair(t, 'en', field('json'), { title: null }, { title: '' }).difference).toBe('Title')
  })

  it('shows at most five differing entries', () => {
    const pair = conflictValuePair(
      t,
      'en',
      field('repeater'),
      Array.from({ length: 8 }, (_, i) => ({ a: i })),
      Array.from({ length: 8 }, (_, i) => ({ a: i + 1 })),
    )
    expect(pair.items.map((item) => item.label)).toEqual(['Row 1', 'Row 2', 'Row 3', 'Row 4', 'Row 5'])
    expect(pair.difference).toBe('8 of 8 rows differ')
    expect(pair.items[0]).toEqual({ label: 'Row 1', stored: 'Changed content', mine: 'Changed content' })
  })
})

const named =
  (names: Record<string, string>): ValueNames =>
  (id) => {
    const name = names[id]
    return name === undefined ? { state: 'missing' } : { name, state: 'found' }
  }

describe('a link in the conflict dialog', () => {
  const link = field('link')
  const lookUp = named({ p1: 'Summer party', p2: 'Contact' })
  const internal = (id: string, over: Record<string, string> = {}) => ({
    type: 'internal',
    collection: 'pages',
    id,
    ...over,
  })

  it('names the target by the title of the entry or the address, with the link text and the anchor where set', () => {
    expect(conflictValueText(t, 'en', link, internal('p1', { label: 'More', hash: 'programme' }), { lookUp })).toBe(
      'Summer party; Link text: More; Anchor: programme',
    )
    expect(conflictValueText(t, 'en', link, { type: 'external', url: 'https://example.org/a' })).toBe(
      'https://example.org/a',
    )
    expect(conflictValueText(t, 'en', link, { type: 'email', email: 'info@example.org', label: 'Write' })).toBe(
      'info@example.org; Link text: Write',
    )
    expect(conflictValueText(t, 'en', link, { type: 'tel', tel: '+49 30 1' })).toBe('+49 30 1')
    expect(
      conflictValueText(catalogTranslate('de'), 'de', link, internal('p1', { label: 'Mehr', hash: 'programm' }), {
        lookUp,
      }),
    ).toBe('Summer party; Linktext: Mehr; Anker: programm')
  })

  it('shows both targets without a line of differing parts, and names the part where both read alike', () => {
    expect(conflictValuePair(t, 'en', link, internal('p1'), internal('p2'), { lookUp })).toEqual({
      stored: 'Summer party',
      mine: 'Contact',
      difference: null,
      items: [],
    })
    expect(conflictValuePair(t, 'en', link, internal('x1'), internal('x2'))).toEqual({
      stored: '(selection)',
      mine: '(selection)',
      difference: 'Target',
      items: [],
    })
  })

  it('shows two long addresses from where they part', () => {
    const address = `https://example.org/${'a'.repeat(300)}`
    const pair = conflictValuePair(
      t,
      'en',
      link,
      { type: 'external', url: `${address}/theirs` },
      { type: 'external', url: `${address}/mine` },
    )
    expect(pair.stored).toContain('/theirs')
    expect(pair.mine).toContain('/mine')
  })

  it('names links inside the rows of a list', () => {
    const rows = field('repeater', {
      fields: { target: { type: 'link', required: false, unique: false, label: { en: 'Goes to' } } },
    })
    expect(
      conflictValuePair(t, 'en', rows, [{ target: internal('p1') }], [{ target: internal('p2') }], { lookUp }).items,
    ).toEqual([{ label: 'Row 1', stored: 'Goes to: Summer party', mine: 'Goes to: Contact' }])
  })
})

describe('the SEO area in the conflict dialog', () => {
  const seo = field('json')

  it('writes each set part on a line under the label of the form', () => {
    const value = { title: 'Party', description: 'All about it', noindex: true }
    expect(conflictValueText(t, 'en', seo, value, { name: 'seo' })).toBe(
      'Meta title: Party\nMeta description: All about it\nHide from search engines: Yes',
    )
    expect(conflictValueText(catalogTranslate('de'), 'de', seo, value, { name: 'seo', searched: true })).toBe(
      'Meta-Titel: Party\nMeta-Beschreibung: All about it\nVor Suchmaschinen und Website-Suche verbergen: Ja',
    )
    expect(conflictValueText(t, 'en', seo, {}, { name: 'seo' })).toBe('(empty)')
  })

  it('shows only the parts that changed', () => {
    const pair = conflictValuePair(
      t,
      'en',
      seo,
      { title: 'Old', description: 'Same' },
      { description: 'Same', noindex: true },
      { name: 'seo' },
    )
    expect(pair).toEqual({
      stored: 'Meta title: Old\nHide from search engines: No',
      mine: 'Meta title: (empty)\nHide from search engines: Yes',
      difference: null,
      items: [],
    })
  })

  it('names what differs where nothing shown differs', () => {
    const pair = conflictValuePair(
      t,
      'en',
      seo,
      { title: 'Same' },
      { title: 'Same', canonicalUrl: '/a' },
      { name: 'seo' },
    )
    expect(pair).toEqual({
      stored: 'Meta title: Same',
      mine: 'Meta title: Same',
      difference: 'Canonical Url',
      items: [],
    })
  })

  it('shows two long descriptions from where they part', () => {
    const shared = 'Same beginning. '.repeat(20)
    const pair = conflictValuePair(
      t,
      'en',
      seo,
      { description: `${shared}theirs` },
      { description: `${shared}mine` },
      { name: 'seo' },
    )
    expect(pair.stored).toContain('theirs')
    expect(pair.mine).toContain('mine')
  })
})

describe('a file in the conflict dialog', () => {
  const photo = field('media')
  const lookUp = named({ m1: 'harbour.jpg', m2: 'market.jpg' })
  const ids = ['1b671a64-40d5-491e-99b0-da01ff1f3341', '9c858901-8a57-4791-81fe-4c455b099bc9']

  it('names files by their name and never by their id', () => {
    expect(conflictValueText(t, 'en', photo, 'm1', { lookUp })).toBe('harbour.jpg')
    expect(conflictValueText(t, 'en', photo, ids[0])).toBe('(selection)')
    expect(conflictValuePair(t, 'en', photo, ids[0], ids[1])).toEqual({
      stored: '(selection)',
      mine: '(selection)',
      difference: 'File',
      items: [],
    })
    expect(conflictValuePair(t, 'en', photo, ['m1'], ['m2'], { lookUp }).items).toEqual([
      { label: 'Entry 1', stored: 'harbour.jpg', mine: 'market.jpg' },
    ])
  })

  it('keeps the general sentence for a value of a field type it cannot show', () => {
    expect(conflictValueText(t, 'en', field('site-map'), { lat: 1 })).toBe('Changed content')
  })
})

describe('a relation in the conflict dialog', () => {
  const department: SerializedField = {
    ...field('relation'),
    relation: { collection: 'departments', many: false, labelField: 'name' },
  }
  const asked: unknown[] = []
  const lookUp: ValueNames = (id, collection, labelField) => {
    asked.push([collection, labelField])
    return id === 'd1'
      ? { name: 'Sales', state: 'found' }
      : { state: id === 'd2' ? 'pending' : id === 'd3' ? 'unavailable' : 'missing' }
  }

  it('names the entry by its title, asked from the collection of the field', () => {
    asked.length = 0
    expect(conflictValueText(t, 'en', department, 'd1', { lookUp })).toBe('Sales')
    expect(asked).toEqual([['departments', 'name']])
  })

  it('says what the field itself says where there is no title, and never shows the id', () => {
    expect(conflictValueText(t, 'en', department, 'd2', { lookUp })).toBe(t('combobox.loading'))
    expect(conflictValueText(t, 'en', department, 'd3', { lookUp })).toBe(t('combobox.not_loaded'))
    expect(conflictValueText(t, 'en', department, 'd4', { lookUp })).toBe(t('combobox.not_found'))
    expect(conflictValueText(t, 'en', department, 'd4')).toBe('(selection)')
    expect(conflictValuePair(t, 'en', department, 'd4', 'd5', { lookUp })).toEqual({
      stored: t('combobox.not_found'),
      mine: t('combobox.not_found'),
      difference: 'Entry',
      items: [],
    })
  })

  it('names the entries of a list and of the rows of a repeater', () => {
    const many: SerializedField = { ...department, relation: { collection: 'departments', many: true } }
    expect(conflictValuePair(t, 'en', many, ['d1'], ['d4'], { lookUp }).items).toEqual([
      { label: 'Entry 1', stored: 'Sales', mine: t('combobox.not_found') },
    ])
    const rows = field('repeater', { fields: { in: { ...department, label: { en: 'In' } } } })
    expect(conflictValuePair(t, 'en', rows, [{ in: 'd1' }], [{ in: 'd4' }], { lookUp }).items).toEqual([
      { label: 'Row 1', stored: 'In: Sales', mine: `In: ${t('combobox.not_found')}` },
    ])
  })

  it('names a missing link target and a missing file as their fields do', () => {
    expect(
      conflictValueText(t, 'en', field('link'), { type: 'internal', collection: 'pages', id: 'gone' }, { lookUp }),
    ).toBe(t('combobox.not_found'))
    expect(conflictValueText(t, 'en', field('media'), 'gone', { lookUp })).toBe(t('field.media.notFound'))
  })
})

describe('what a comparison must not hide', () => {
  it('shows a long line of a list row from where the two versions part', () => {
    const rows = field('repeater', {
      fields: {
        note: { type: 'text', required: false, unique: false, label: { en: 'Note' } },
        link: { type: 'link', required: false, unique: false, label: { en: 'Link' } },
      },
    })
    const shared = 'Same beginning. '.repeat(20)
    const url = `https://example.org/${'a'.repeat(300)}`
    const [item] = conflictValuePair(
      t,
      'en',
      rows,
      [{ note: `${shared}theirs`, link: { type: 'external', url: `${url}/theirs` } }],
      [{ note: `${shared}mine`, link: { type: 'external', url: `${url}/mine` } }],
    ).items
    expect(item?.stored).toContain('theirs\n')
    expect(item?.stored).toContain('/theirs')
    expect(item?.mine).toContain('mine\n')
    expect(item?.mine).toContain('/mine')
  })

  it('does not call a cleared SEO part or an unticked hiding a difference', () => {
    const pair = conflictValuePair(
      t,
      'en',
      field('json'),
      { title: 'Same', description: '', noindex: false },
      { title: 'Same' },
      { name: 'seo' },
    )
    expect(pair.difference).toBeNull()
  })

  it('says that a file or an entry that cannot be read is not loaded', () => {
    const lookUp: ValueNames = () => ({ state: 'unavailable' })
    expect(conflictValueText(t, 'en', field('media'), 'f1', { lookUp })).toBe(t('combobox.not_loaded'))
    expect(
      conflictValueText(t, 'en', field('link'), { type: 'internal', collection: 'pages', id: 'p1' }, { lookUp }),
    ).toBe(t('combobox.not_loaded'))
  })
})
