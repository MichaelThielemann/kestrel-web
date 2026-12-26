import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { gapGroups, gapList, gapPlaces, joinedPlaces, listedPlaces, placeLines, problemPlaces } from './gap-places'

const t = catalogTranslate('en')
const field = (type: string, label: string, options?: Record<string, unknown>) => boundaryCast<SerializedField>({ type, label, required: true, unique: false, ...(options ? { options } : {}) }, 'json')
const schema = {
  fields: { title: field('text', 'Title'), body: field('blocks', 'Body'), days: field('repeater', 'Days', { fields: { label: field('text', 'Label') } }) },
  blocks: [
    boundaryCast<SerializedBlock>({ name: 'teaser', label: 'Teaser', fields: { heading: field('text', 'Heading') } }, 'json'),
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
const named = (paths: string[], total = paths.length, locale?: string, shown?: string) => gapPlaces([{ paths, total, ...(locale ? { locale } : {}) }], document, schema, 'en', t, shown)
const at = (block: string, position: number) => `${block} (position ${position})`

describe('gapPlaces', () => {
  it('names a field and a row by their labels and a block as the editor names it, nested too', () => {
    expect(named(['/title', '/days/1/label', '/body/1/props/heading'])).toBe(`Title, Days › Row 2 › Label, ${at('Teaser', 2)} › Heading`)
    expect(named(['/body/0/slots/main/0/props/heading'])).toBe(`${at('Columns', 1)} › ${at('Teaser', 1)} › Heading`)
  })

  it('tells blocks of one name apart by the position of their parent, and by the slot where the parent has several', () => {
    const columns = (id: string) => ({ id, type: 'columns', slots: { main: [{ id: `${id}t`, type: 'teaser' }] } })
    expect(gapPlaces([{ paths: ['/body/0/slots/main/0/props/heading', '/body/1/slots/main/0/props/heading'], total: 2 }], { body: [columns('a'), columns('b')] }, schema, 'en', t))
      .toBe(`${at('Columns', 1)} › ${at('Teaser', 1)} › Heading, ${at('Columns', 2)} › ${at('Teaser', 1)} › Heading`)
    expect(gapPlaces([{ paths: ['/body/0/slots/aside/0/props/heading'], total: 1 }], { body: [{ id: 'a', type: 'split', slots: { aside: [{ id: 'b', type: 'teaser' }] } }] }, schema, 'en', t))
      .toBe(`${at('Split', 1)} › Aside › ${at('Teaser', 1)} › Heading`)
  })

  it('counts rows of any other list, whether or not the field is known', () => {
    expect(named(['/contacts/0/phone', '/gallery/1'])).toBe('Contacts › Row 1 › Phone, Gallery › Row 2')
  })

  it('tells two blocks of one kind apart', () => {
    expect(gapPlaces([{ paths: ['/body/0/props/heading', '/body/1/props/heading'], total: 2 }], { body: [{ id: 'a', type: 'teaser' }, { id: 'b', type: 'teaser' }] }, schema, 'en', t)).toBe(`${at('Teaser', 1)} › Heading, ${at('Teaser', 2)} › Heading`)
  })

  it('names up to three places over all languages and counts the rest from the totals', () => {
    expect(gapPlaces([{ locale: 'de', paths: ['/title', '/days/0/label'], total: 5 }, { locale: 'en', paths: ['/title', '/days/1/label'], total: 4 }], document, schema, 'en', t, 'de')).toBe('Title, Days › Row 1 › Label, Title (EN) and 6 more')
  })

  it('takes the label of a field in a block of unknown type only when every type with that field names it alike', () => {
    expect(named(['/body/5/props/subHeading', '/body/0/slots/main/4/props/heading', '/openingHours'])).toBe(`${at('Block', 6)}, ${at('Columns', 1)} › ${at('Block', 5)} › Heading, Opening Hours`)
    const quote = boundaryCast<SerializedBlock>({ name: 'quote', label: 'Quote', fields: { heading: field('text', 'Headline') } }, 'json')
    expect(gapPlaces([{ paths: ['/body/5/props/heading'], total: 1 }], {}, { fields: schema.fields, blocks: [...schema.blocks, quote] }, 'en', t)).toBe(at('Block', 6))
  })

  it('names the gaps of one block once when nothing tells them apart, in the list and in the count', () => {
    expect(named(['/body/5/props/first', '/body/5/props/second', '/title'], 10)).toBe(`${at('Block', 6)}, Title and 7 more`)
  })

  it('names a block by its type alone, without its excerpt or alias', () => {
    const body = [{ id: 'a', type: 'teaser', alias: 'Intro', props: { heading: 'Welcome' } }]
    expect(gapPlaces([{ paths: ['/body/0/props/heading'], total: 1 }], { body }, schema, 'en', t)).toBe(`${at('Teaser', 1)} › Heading`)
  })

  it('names a language only when it is not the one shown', () => {
    expect(named(['/title'], 1, 'de', 'de')).toBe('Title')
    expect(named(['/title'], 1, 'en', 'de')).toBe('Title (EN)')
  })

  it('names the places of each language from the document that came with it', () => {
    const groups = [{ locale: 'de', paths: ['/body/0/props/heading'], total: 1, document: { body: [{ id: 'a', type: 'teaser' }] } }, { locale: 'en', paths: ['/body/0/props/heading'], total: 1, document: { body: [{ id: 'b', type: 'columns' }] } }]
    expect(gapPlaces(groups, {}, schema, 'en', t, 'de')).toBe(`${at('Teaser', 1)} › Heading, ${at('Columns', 1)} › Heading (EN)`)
  })

  it('reads the groups of an answer and nothing else', () => {
    expect(gapGroups([{ locale: 'de', paths: ['/title'], total: 1 }, { paths: 'x' }, null])).toEqual([{ locale: 'de', paths: ['/title'], total: 1 }])
    expect(gapGroups(undefined)).toEqual([])
  })
})

describe('the places a reader can be led to', () => {
  it('are those the sentence names, with a pointer where the place is of the language shown', () => {
    const groups = [{ paths: ['/title'], total: 1 }, { locale: 'de', paths: ['/title'], total: 1 }]

    expect(gapList(groups, {}, schema, 'en', t, 'en').links).toEqual([{ label: 'Title', pointer: '/title' }, { label: 'Title (DE)', locale: 'de' }])
  })
})

describe('gapList', () => {
  it('names three places, a line each, and counts what the answer does not list among the rest', () => {
    const found = gapList([{ paths: [0, 1, 2, 3].map((row) => `/days/${row}/label`), total: 6 }], {}, schema, 'en', t)

    expect(found).toEqual({ lines: found.links.map(({ label }) => label), links: [0, 1, 2].map((row) => ({ label: `Days › Row ${row + 1} › Label`, pointer: `/days/${row}/label` })), rest: 3 })
    expect(placeLines(t, found)).toEqual([...found.lines, t('gaps.rest', { n: 3 })])
    expect(placeLines(t, { ...found, rest: 0 })).toEqual(found.lines)
  })
})

describe('listedPlaces', () => {
  it('ends the line at the name where nothing is known to be wrong there', () => {
    expect(listedPlaces([{ label: 'Days', cause: 'No.', pointer: '/days' }, { label: 'Title' }])).toEqual({ lines: ['Days: No.', 'Title'], links: [{ label: 'Days', pointer: '/days' }, { label: 'Title' }], rest: 0 })
  })
})

describe('problemPlaces', () => {
  it('names each refused field of a block with its cause and leads to it', () => {
    const found = problemPlaces([{ pointer: '/body/1/props/heading', cause: 'Add at least 2 rows.' }, { pointer: '/body/0', cause: 'Not allowed.' }], document, schema, 'en', t)

    expect(found.lines).toEqual([`${at('Teaser', 2)} › Heading: Add at least 2 rows.`, `${at('Columns', 1)}: Not allowed.`])
    expect(found.links).toEqual([{ label: `${at('Teaser', 2)} › Heading`, pointer: '/body/1/props/heading' }, { label: at('Columns', 1), pointer: '/body/0' }])
  })

  it('names three and counts the rest, and one that reads like another once', () => {
    const found = problemPlaces([0, 1, 1, 2, 3, 4].map((row) => ({ pointer: `/days/${row}/label`, cause: 'No.' })), document, schema, 'en', t)

    expect(found).toEqual({ lines: [1, 2, 3].map((row) => `Days › Row ${row} › Label: No.`), links: [0, 1, 2].map((row) => ({ label: `Days › Row ${row + 1} › Label`, pointer: `/days/${row}/label` })), rest: 2 })
  })
})

describe('a place of a page field that its condition hides', () => {
  const hiding = { ...schema, fields: { ...schema.fields, reason: boundaryCast<SerializedField>({ type: 'text', label: 'Reason', required: true, unique: false, condition: { field: 'title', is: 'none' } }, 'json') } }
  const groups = [{ paths: ['/reason', '/title'], total: 2 }]

  it('says which field hides it and does not lead there', () => {
    expect(gapPlaces(groups, { title: '' }, hiding, 'en', t)).toBe('Reason (hidden, depends on Title), Title')
    expect(gapList(groups, { title: '' }, hiding, 'en', t).links).toEqual([{ label: 'Reason (hidden, depends on Title)', hiddenBy: 'Title' }, { label: 'Title', pointer: '/title' }])
  })

  it('claims nothing about hidden fields where the document is not known, for all languages or for one', () => {
    expect(gapPlaces(groups, null, hiding, 'en', t)).toBe('Reason, Title')
    expect(gapList([{ locale: 'de', paths: ['/reason'], total: 1, document: null }], { title: '' }, hiding, 'en', t, 'en').links).toEqual([{ label: 'Reason (DE)', locale: 'de' }])
  })

  it('does not take the document shown for that of another language', () => {
    expect(gapList([{ locale: 'de', paths: ['/reason'], total: 1 }], { title: '' }, hiding, 'en', t, 'en').links).toEqual([{ label: 'Reason (DE)', locale: 'de' }])
  })
})

describe('a place in a block or row that its condition hides', () => {
  const hidden = (label: string, on: string) => boundaryCast<SerializedField>({ type: 'text', label, required: true, unique: false, condition: { field: on, is: 'shop' } }, 'json')
  const own = {
    fields: { body: field('blocks', 'Body'), days: field('repeater', 'Days', { fields: { kind: field('text', 'Kind'), code: hidden('Code', 'kind') } }) },
    blocks: [boundaryCast<SerializedBlock>({ name: 'offer', label: 'Offer', fields: { kind: { ...field('text', 'Kind'), default: 'none' }, code: hidden('Code', 'kind') } }, 'json')],
  }

  it('names the field and says which field hides it', () => {
    const value = { body: [{ id: 'a', type: 'offer', props: {} }], days: [{ kind: 'none' }] }
    expect(gapPlaces([{ paths: ['/body/0/props/code', '/days/0/code'], total: 2 }], value, own, 'en', t))
      .toBe(`${at('Offer', 1)} › Code (hidden, depends on Kind), Days › Row 1 › Code (hidden, depends on Kind)`)
    expect(gapList([{ paths: ['/body/0/props/code'], total: 1 }], value, own, 'en', t).links).toEqual([{ label: `${at('Offer', 1)} › Code (hidden, depends on Kind)`, hiddenBy: 'Kind' }])
  })

  it('says nothing about a field its condition shows', () => {
    const value = { body: [{ id: 'a', type: 'offer', props: { kind: 'shop' } }] }
    expect(gapPlaces([{ paths: ['/body/0/props/code'], total: 1 }], value, own, 'en', t)).toBe(`${at('Offer', 1)} › Code`)
  })

  it('calls a row field shown that only the default of a sibling would hide, since rows take no default', () => {
    const rows = { fields: { days: field('repeater', 'Days', { fields: { kind: { ...field('text', 'Kind'), default: 'none' }, code: boundaryCast<SerializedField>({ type: 'text', label: 'Code', required: true, unique: false, condition: { not: { field: 'kind', is: 'none' } } }, 'json') } }) }, blocks: [] }
    expect(gapList([{ paths: ['/days/0/code'], total: 1 }], { days: [{}] }, rows, 'en', t).links).toEqual([{ label: 'Days › Row 1 › Code', pointer: '/days/0/code' }])
  })
})

describe('the places of several parts in one notice', () => {
  const part = (fix: string | undefined, ...names: string[]) => ({ ...listedPlaces(names.map((label) => ({ label, pointer: `/${label}` }))), ...(fix === undefined ? {} : { fix }) })

  it('names the first three over all of them and counts the others', () => {
    expect(joinedPlaces([part(undefined, 'a', 'b'), part(undefined, 'c', 'd', 'e', 'f')])).toEqual({ lines: ['a', 'b', 'c'], links: ['a', 'b', 'c'].map((label) => ({ label, pointer: `/${label}` })), rest: 3 })
  })

  it('keeps the way out only where every part has the same', () => {
    expect(joinedPlaces([part('x', 'a'), part('x', 'b')]).fix).toBe('x')
    expect(joinedPlaces([part('x', 'a'), part(undefined, 'b')]).fix).toBeUndefined()
    expect(joinedPlaces([part('x', 'a'), part('y', 'b')]).fix).toBeUndefined()
  })
})
