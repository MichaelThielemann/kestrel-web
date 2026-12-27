import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { formOrder, gapGroups, gapList, gapPlaces, listedPlaces, markedPlaces, placeLines } from './gap-places'
import { validationText } from './validation-text'

const t = catalogTranslate('en')
const field = (type: string, label: string, options?: Record<string, unknown>) =>
  boundaryCast<SerializedField>({ type, label, required: true, unique: false, ...(options ? { options } : {}) }, 'json')
const schema = {
  fields: {
    title: field('text', 'Title'),
    body: field('blocks', 'Body'),
    days: field('repeater', 'Days', { fields: { label: field('text', 'Label') } }),
  },
  blocks: [
    boundaryCast<SerializedBlock>(
      { name: 'teaser', label: 'Teaser', fields: { heading: field('text', 'Heading') } },
      'json',
    ),
    boundaryCast<SerializedBlock>({ name: 'columns', label: 'Columns', slots: ['main'], fields: {} }, 'json'),
    boundaryCast<SerializedBlock>({ name: 'split', label: 'Split', slots: ['main', 'aside'], fields: {} }, 'json'),
  ],
}
const document = {
  body: [
    { id: 'a', type: 'columns', props: {}, slots: { main: [{ id: 'b', type: 'teaser', props: {} }] } },
    { id: 'c', type: 'teaser', props: {} },
  ],
}
const named = (paths: string[], total = paths.length, locale?: string, shown?: string) =>
  gapPlaces([{ paths, total, ...(locale ? { locale } : {}) }], document, schema, 'en', t, shown)
const at = (block: string, position: number) => `${block} (position ${position})`

describe('gapPlaces', () => {
  it('names a field and a row by their labels and a block as the editor names it, nested too', () => {
    expect(named(['/title', '/days/1/label', '/body/1/props/heading'])).toBe(
      `Title, Days › Row 2 › Label, ${at('Teaser', 2)} › Heading`,
    )
    expect(named(['/body/0/slots/main/0/props/heading'])).toBe(`${at('Columns', 1)} › ${at('Teaser', 1)} › Heading`)
  })

  it('tells blocks of one name apart by the position of their parent, and by the slot where the parent has several', () => {
    const columns = (id: string) => ({ id, type: 'columns', slots: { main: [{ id: `${id}t`, type: 'teaser' }] } })
    expect(
      gapPlaces(
        [{ paths: ['/body/0/slots/main/0/props/heading', '/body/1/slots/main/0/props/heading'], total: 2 }],
        { body: [columns('a'), columns('b')] },
        schema,
        'en',
        t,
      ),
    ).toBe(`${at('Columns', 1)} › ${at('Teaser', 1)} › Heading, ${at('Columns', 2)} › ${at('Teaser', 1)} › Heading`)
    expect(
      gapPlaces(
        [{ paths: ['/body/0/slots/aside/0/props/heading'], total: 1 }],
        { body: [{ id: 'a', type: 'split', slots: { aside: [{ id: 'b', type: 'teaser' }] } }] },
        schema,
        'en',
        t,
      ),
    ).toBe(`${at('Split', 1)} › Aside › ${at('Teaser', 1)} › Heading`)
  })

  it('counts rows of any other list, whether or not the field is known', () => {
    expect(named(['/contacts/0/phone', '/gallery/1'])).toBe('Contacts › Row 1 › Phone, Gallery › Row 2')
  })

  it('tells two blocks of one kind apart', () => {
    expect(
      gapPlaces(
        [{ paths: ['/body/0/props/heading', '/body/1/props/heading'], total: 2 }],
        {
          body: [
            { id: 'a', type: 'teaser' },
            { id: 'b', type: 'teaser' },
          ],
        },
        schema,
        'en',
        t,
      ),
    ).toBe(`${at('Teaser', 1)} › Heading, ${at('Teaser', 2)} › Heading`)
  })

  it('names up to three places over all languages and counts the rest from the totals', () => {
    expect(
      gapPlaces(
        [
          { locale: 'de', paths: ['/title', '/days/0/label'], total: 5 },
          { locale: 'en', paths: ['/title', '/days/1/label'], total: 4 },
        ],
        document,
        schema,
        'en',
        t,
        'de',
      ),
    ).toBe('Title, Days › Row 1 › Label, Title (EN) and 6 more')
  })

  it('takes the label of a field in a block of unknown type only when every type with that field names it alike', () => {
    expect(named(['/body/5/props/subHeading', '/body/0/slots/main/4/props/heading', '/openingHours'])).toBe(
      `Opening Hours, ${at('Columns', 1)} › ${at('Block', 5)} › Heading, ${at('Block', 6)}`,
    )
    const quote = boundaryCast<SerializedBlock>(
      { name: 'quote', label: 'Quote', fields: { heading: field('text', 'Headline') } },
      'json',
    )
    expect(
      gapPlaces(
        [{ paths: ['/body/5/props/heading'], total: 1 }],
        {},
        { fields: schema.fields, blocks: [...schema.blocks, quote] },
        'en',
        t,
      ),
    ).toBe(at('Block', 6))
  })

  it('names the gaps of one block once when nothing tells them apart, in the list and in the count', () => {
    expect(named(['/body/5/props/first', '/body/5/props/second', '/title'], 10)).toBe(
      `Title, ${at('Block', 6)} and 7 more`,
    )
  })

  it('names a block by its type alone, without its excerpt or alias', () => {
    const body = [{ id: 'a', type: 'teaser', alias: 'Intro', props: { heading: 'Welcome' } }]
    expect(gapPlaces([{ paths: ['/body/0/props/heading'], total: 1 }], { body }, schema, 'en', t)).toBe(
      `${at('Teaser', 1)} › Heading`,
    )
  })

  it('names a language only when it is not the one shown', () => {
    expect(named(['/title'], 1, 'de', 'de')).toBe('Title')
    expect(named(['/title'], 1, 'en', 'de')).toBe('Title (EN)')
  })

  it('names the places of each language from the document that came with it', () => {
    const groups = [
      { locale: 'de', paths: ['/body/0/props/heading'], total: 1, document: { body: [{ id: 'a', type: 'teaser' }] } },
      { locale: 'en', paths: ['/body/0/props/heading'], total: 1, document: { body: [{ id: 'b', type: 'columns' }] } },
    ]
    expect(gapPlaces(groups, {}, schema, 'en', t, 'de')).toBe(
      `${at('Teaser', 1)} › Heading, ${at('Columns', 1)} › Heading (EN)`,
    )
  })

  it('reads the groups of an answer and nothing else', () => {
    expect(gapGroups([{ locale: 'de', paths: ['/title'], total: 1 }, { paths: 'x' }, null])).toEqual([
      { locale: 'de', paths: ['/title'], total: 1 },
    ])
    expect(gapGroups(undefined)).toEqual([])
  })
})

describe('the places a reader can be led to', () => {
  it('are those the sentence names, with a pointer where the place is of the language shown', () => {
    const groups = [
      { paths: ['/title'], total: 1 },
      { locale: 'de', paths: ['/title'], total: 1 },
    ]

    expect(gapList(groups, {}, schema, 'en', t, 'en').links).toEqual([
      { label: 'Title', pointer: '/title' },
      { label: 'Title (DE)', locale: 'de' },
    ])
  })
})

describe('gapList', () => {
  it('names three places, a line each, and counts what the answer does not list among the rest', () => {
    const found = gapList([{ paths: [0, 1, 2, 3].map((row) => `/days/${row}/label`), total: 6 }], {}, schema, 'en', t)

    expect(found).toEqual({
      lines: found.links.map(({ label }) => label),
      links: [0, 1, 2].map((row) => ({ label: `Days › Row ${row + 1} › Label`, pointer: `/days/${row}/label` })),
      rest: 3,
    })
    expect(placeLines(t, found)).toEqual([...found.lines, t('gaps.rest', { n: 3 })])
    expect(placeLines(t, { ...found, rest: 0 })).toEqual(found.lines)
  })
})

describe('listedPlaces', () => {
  it('ends the line at the name where nothing is known to be wrong there', () => {
    expect(listedPlaces([{ label: 'Days', cause: 'No.', pointer: '/days' }, { label: 'Title' }])).toEqual({
      lines: ['Days: No.', 'Title'],
      links: [{ label: 'Days', pointer: '/days' }, { label: 'Title' }],
      rest: 0,
    })
  })
})

describe('how many places a notice names', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, row) => ({ label: `Row ${row + 1}`, cause: 'No.' }))

  it('names three and counts the others, and names a fourth instead of counting it', () => {
    expect(listedPlaces(rows(3))).toMatchObject({ lines: { length: 3 }, rest: 0 })
    expect(listedPlaces(rows(4))).toMatchObject({ lines: { length: 4 }, links: { length: 4 }, rest: 0 })
    expect(listedPlaces(rows(5))).toMatchObject({ lines: { length: 3 }, links: { length: 3 }, rest: 2 })
  })

  it('names one that reads like another once', () => {
    expect(listedPlaces([...rows(2), ...rows(2)])).toMatchObject({ lines: ['Row 1: No.', 'Row 2: No.'], rest: 0 })
  })

  it('does so for empty required fields, and counts what has no name beside three', () => {
    const paths = [0, 1, 2, 3].map((row) => `/days/${row}/label`)
    expect(gapList([{ paths, total: 4 }], document, schema, 'en', t)).toMatchObject({ lines: { length: 4 }, rest: 0 })
    expect(gapList([{ paths, total: 5 }], document, schema, 'en', t)).toMatchObject({ lines: { length: 3 }, rest: 2 })
  })
})

describe('markedPlaces', () => {
  it('names each refused field of a block with its cause and leads to it', () => {
    expect(
      markedPlaces(
        [
          { pointer: '/body/0', cause: 'Not allowed.' },
          { pointer: '/body/1/props/heading', cause: 'Add at least 2 rows.' },
        ],
        document,
        schema,
        'en',
        t,
      ),
    ).toEqual([
      { label: at('Columns', 1), pointer: '/body/0', cause: 'Not allowed.' },
      { label: `${at('Teaser', 2)} › Heading`, pointer: '/body/1/props/heading', cause: 'Add at least 2 rows.' },
    ])
  })

  it('says of a refused choice what its field says, in a block, a row and a field of the form, and leaves every other text', () => {
    const choice = (options: Record<string, unknown> = {}) =>
      field('choice', 'Mood', { choices: [{ value: 'calm', label: 'Calm' }], ...options })
    const moods = { mood: choice(), moods: choice({ multiple: true }), heading: field('text', 'Heading') }
    const own = {
      fields: { ...schema.fields, ...moods, days: field('repeater', 'Days', { fields: moods }) },
      blocks: [boundaryCast<SerializedBlock>({ name: 'teaser', label: 'Teaser', fields: moods }, 'json')],
    }
    const causesOf = (
      mood: unknown,
      several: unknown,
      key: 'validation.invalidSelection' | 'validation.invalidFormat' | 'validation.maxLength',
    ) => {
      const values = { mood, moods: several, heading: 'x' }
      const cause = validationText(t, 'en', { key })
      const pointers = ['', '/days/0', '/body/0/props'].flatMap((base) =>
        Object.keys(moods).map((name) => `${base}/${name}`),
      )
      return markedPlaces(
        pointers.map((pointer) => ({ pointer, cause })),
        { ...values, days: [values], body: [{ id: 'a', type: 'teaser', props: values }] },
        own,
        'en',
        t,
      ).map((place) => [place.pointer?.split('/').at(-1), place.cause === cause ? 'as sent' : place.cause])
    }
    const [one, several] = [
      validationText(t, 'en', { key: 'validation.invalidSelection' }),
      validationText(t, 'en', { key: 'validation.invalidSelections' }),
    ]

    for (const [said, wanted] of [
      ['validation.invalidSelection', { mood: 'as sent', moods: several, heading: 'as sent' }],
      ['validation.invalidFormat', { mood: one, moods: several, heading: 'as sent' }],
    ] as const) {
      const found = causesOf('gone', ['calm', 'gone'], said)
      expect(found).toHaveLength(9)
      for (const [name = '', cause] of found)
        expect(cause, `${said} ${name}`).toBe(Object.entries(wanted).find(([key]) => key === name)?.[1])
    }
    for (const [, cause] of [
      ...causesOf('calm', ['calm'], 'validation.invalidFormat'),
      ...causesOf('gone', ['gone'], 'validation.maxLength'),
    ])
      expect(cause).toBe('as sent')
  })

  it('takes the name of a mark that brings its own, and leads past what a condition hides', () => {
    const layout: SerializedField = { type: 'text', label: 'Layout', required: false, unique: false }
    const hides = {
      ...schema,
      fields: {
        ...schema.fields,
        layout,
        note: { ...layout, label: 'Note', condition: { field: 'layout', is: 'wide' } },
      },
    }
    expect(
      markedPlaces(
        [{ pointer: '/note', cause: 'Gone.', label: 'Remark' }],
        { ...document, layout: 'plain' },
        hides,
        'en',
        t,
      ),
    ).toEqual([
      {
        label: 'Remark (hidden, depends on Layout)',
        pointer: '/layout',
        place: '/note',
        cause: 'Gone.',
        hiddenBy: ['Layout'],
      },
    ])
  })
})

describe('the order of the places', () => {
  const marks = (...pointers: string[]) => pointers.map((pointer) => ({ pointer, cause: 'No.' }))
  const orderOf = (pointers: string[], own = schema) =>
    markedPlaces(marks(...pointers), document, own, 'en', t).map(({ pointer }) => pointer)

  it('is that of the form: its fields as arranged with their rows by position, then what it leaves out, then the blocks', () => {
    const own = { ...schema, order: ['days', 'title'] }
    expect(
      orderOf(
        ['/body/1/props/heading', '/body/0', '/unknown', '/title', '/days/10/label', '/days/2/label', '/days/2'],
        own,
      ),
    ).toEqual(['/days/2', '/days/2/label', '/days/10/label', '/title', '/unknown', '/body/0', '/body/1/props/heading'])
  })

  it('keeps the rows of a list it does not know together', () => {
    expect(orderOf(['/links/1/url', '/contacts/1/phone', '/links/0/url', '/contacts/0/phone'])).toEqual([
      '/contacts/0/phone',
      '/contacts/1/phone',
      '/links/0/url',
      '/links/1/url',
    ])
  })

  it('arranges the fields of a row and of a block as their own layouts do', () => {
    const inner = { a: field('text', 'A'), b: field('text', 'B') }
    const layout = [{ kind: 'row', fields: ['b', 'a'], tracks: [1, 1] }]
    const own = {
      fields: {
        days: field('repeater', 'Days', { fields: inner, fieldLayout: layout }),
        body: field('blocks', 'Body'),
      },
      blocks: [
        boundaryCast<SerializedBlock>({ name: 'teaser', label: 'Teaser', fields: inner, fieldLayout: layout }, 'json'),
      ],
    }
    const value = { days: [{}], body: [{ id: 'x', type: 'teaser', props: {} }] }
    const found = markedPlaces(
      marks('/body/0/props/a', '/body/0/props/b', '/days/0/a', '/days/0/b'),
      value,
      own,
      'en',
      t,
    )
    expect(found.map(({ pointer }) => pointer)).toEqual([
      '/days/0/b',
      '/days/0/a',
      '/body/0/props/b',
      '/body/0/props/a',
    ])
  })

  it('holds for empty required fields within each language', () => {
    const groups = [
      { paths: ['/title', '/days/0/label'], total: 2 },
      { locale: 'de', paths: ['/title', '/days/1/label'], total: 2, document: null },
    ]
    expect(gapList(groups, document, { ...schema, order: ['days', 'title'] }, 'en', t, 'en').lines).toEqual([
      'Days › Row 1 › Label',
      'Title',
      'Days › Row 2 › Label (DE)',
      'Title (DE)',
    ])
  })

  it('puts the fields a layout leaves out behind it and those of the search settings last', () => {
    const fields = { seoTitle: 1, title: 1, extra: 1, slug: 1 }
    expect(formOrder(fields, [{ kind: 'row', fields: ['slug', 'title'], tracks: [1, 1] }], ['seoTitle'])).toEqual([
      'slug',
      'title',
      'extra',
      'seoTitle',
    ])
  })
})

describe('a place of a page field that its condition hides', () => {
  const hiding = {
    ...schema,
    fields: {
      ...schema.fields,
      reason: boundaryCast<SerializedField>(
        { type: 'text', label: 'Reason', required: true, unique: false, condition: { field: 'title', is: 'none' } },
        'json',
      ),
    },
  }
  const groups = [{ paths: ['/reason', '/title'], total: 2 }]

  it('says which field hides it and does not lead there', () => {
    expect(gapPlaces(groups, { title: '' }, hiding, 'en', t)).toBe('Title, Reason (hidden, depends on Title)')
    expect(gapList(groups, { title: '' }, hiding, 'en', t).links).toEqual([
      { label: 'Title', pointer: '/title' },
      { label: 'Reason (hidden, depends on Title)', hiddenBy: 'Title' },
    ])
  })

  it('claims nothing about hidden fields where the document is not known, for all languages or for one', () => {
    expect(gapPlaces(groups, null, hiding, 'en', t)).toBe('Title, Reason')
    expect(
      gapList([{ locale: 'de', paths: ['/reason'], total: 1, document: null }], { title: '' }, hiding, 'en', t, 'en')
        .links,
    ).toEqual([{ label: 'Reason (DE)', locale: 'de' }])
  })

  it('does not take the document shown for that of another language', () => {
    expect(
      gapList([{ locale: 'de', paths: ['/reason'], total: 1 }], { title: '' }, hiding, 'en', t, 'en').links,
    ).toEqual([{ label: 'Reason (DE)', locale: 'de' }])
  })
})

describe('a place in a block or row that its condition hides', () => {
  const hidden = (label: string, on: string) =>
    boundaryCast<SerializedField>(
      { type: 'text', label, required: true, unique: false, condition: { field: on, is: 'shop' } },
      'json',
    )
  const own = {
    fields: {
      body: field('blocks', 'Body'),
      days: field('repeater', 'Days', { fields: { kind: field('text', 'Kind'), code: hidden('Code', 'kind') } }),
    },
    blocks: [
      boundaryCast<SerializedBlock>(
        {
          name: 'offer',
          label: 'Offer',
          fields: { kind: { ...field('text', 'Kind'), default: 'none' }, code: hidden('Code', 'kind') },
        },
        'json',
      ),
    ],
  }

  it('names the field and says which field hides it', () => {
    const value = { body: [{ id: 'a', type: 'offer', props: {} }], days: [{ kind: 'none' }] }
    expect(gapPlaces([{ paths: ['/body/0/props/code', '/days/0/code'], total: 2 }], value, own, 'en', t)).toBe(
      `Days › Row 1 › Code (hidden, depends on Kind), ${at('Offer', 1)} › Code (hidden, depends on Kind)`,
    )
    expect(gapList([{ paths: ['/body/0/props/code'], total: 1 }], value, own, 'en', t).links).toEqual([
      { label: `${at('Offer', 1)} › Code (hidden, depends on Kind)`, hiddenBy: 'Kind' },
    ])
  })

  it('says nothing about a field its condition shows', () => {
    const value = { body: [{ id: 'a', type: 'offer', props: { kind: 'shop' } }] }
    expect(gapPlaces([{ paths: ['/body/0/props/code'], total: 1 }], value, own, 'en', t)).toBe(
      `${at('Offer', 1)} › Code`,
    )
  })

  it('calls a row field shown that only the default of a sibling would hide, since rows take no default', () => {
    const rows = {
      fields: {
        days: field('repeater', 'Days', {
          fields: {
            kind: { ...field('text', 'Kind'), default: 'none' },
            code: boundaryCast<SerializedField>(
              {
                type: 'text',
                label: 'Code',
                required: true,
                unique: false,
                condition: { not: { field: 'kind', is: 'none' } },
              },
              'json',
            ),
          },
        }),
      },
      blocks: [],
    }
    expect(gapList([{ paths: ['/days/0/code'], total: 1 }], { days: [{}] }, rows, 'en', t).links).toEqual([
      { label: 'Days › Row 1 › Code', pointer: '/days/0/code' },
    ])
  })
})
