import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import {
  copiedNames,
  isUnnamed,
  strayCopy,
  strayIds,
  strayItems,
  strayNote,
  strayPlaces,
  type StrayPart,
} from './stray-note'

const en = catalogTranslate('en')
const de = catalogTranslate('de')
const ID = '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11'
const part = (name: string, value: unknown, kind: StrayPart['kind'] = 'field'): StrayPart => ({
  name,
  value,
  kind,
  within: [name],
})
const context = {
  t: en,
  lang: 'en',
  fields: {},
  blocksField: '',
  blocks: [],
  titleOf: (id: string) => (id === ID ? 'harbour.jpg' : ''),
}

describe('strayItems', () => {
  it.each([
    ['a text in quotes', 'Opens at nine', 'Old Name “Opens at nine”'],
    ['a long text shortened', 'a'.repeat(60), `Old Name “${'a'.repeat(40)}…”`],
    ['the words of markup', '<p>Opens <b>at</b> nine</p>', 'Old Name “Opens at nine”'],
    ['text with a sign that starts no markup as it is', 'a < b', 'Old Name “a < b”'],
    ['a number', 0, 'Old Name (0)'],
    ['yes or no', false, 'Old Name (No)'],
    ['a list by its length', ['a', 'b'], 'Old Name (2 items)'],
    ['an id as what it stands for', ID, 'Old Name (file or entry)'],
    ['anything else without its raw form', { url: 'https://example.test' }, 'Old Name (several values)'],
  ])('names %s', (_what, value, expected) => {
    expect(strayItems(en, 'en', [part('oldName', value)])).toBe(expected)
  })

  it('names a file by its name where that is known', () => {
    expect(strayItems(en, 'en', [part('picture', ID)], context.titleOf)).toBe('Picture (harbour.jpg)')
    expect(strayItems(en, 'en', [part('target', '9b2d0f3a-1c4e-4a8b-9d6f-2e7a5c1b0d42')], () => undefined)).toBe(
      'Target (file or entry)',
    )
  })

  const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((c) => `${c.repeat(8)}-0f52-4d0e-9f56-0a5b2f6f3a11`)
  const titles = (id: string) =>
    ({ [A!]: 'Page: Harbour', [B!]: 'Page: Quay', [C!]: 'plan.pdf', [D!]: 'Page: Pier' })[id]

  it('names the first three of several references and counts the rest', () => {
    expect(strayItems(en, 'en', [part('links', [A, B])], titles)).toBe('Links (Page: Harbour, Page: Quay)')
    expect(strayItems(en, 'en', [part('links', [A, E, B])], titles)).toBe(
      'Links (Page: Harbour, file or entry, Page: Quay)',
    )
    expect(strayItems(en, 'en', [part('links', [A, B, C, D, E])], titles)).toBe(
      'Links (Page: Harbour, Page: Quay, plan.pdf and 2 more)',
    )
    expect(strayItems(de, 'de', [part('links', [A, B, C, D])], titles)).toBe(
      'Links (Page: Harbour, Page: Quay, plan.pdf und 1 weitere)',
    )
  })

  it('counts references none of which is named, and a list that holds more than references', () => {
    expect(strayItems(en, 'en', [part('links', [E, E])], titles)).toBe('Links (2 items)')
    expect(strayItems(en, 'en', [part('links', [A, 'x'])], titles)).toBe('Links (2 items)')
  })

  it('counts the targets that do not exist after the ones that do', () => {
    const answered = (id: string) => titles(id) ?? de('stray.referenceMissing')
    const [F, G] = ['f', '0'].map((c) => `${c.repeat(8)}-0f52-4d0e-9f56-0a5b2f6f3a11`)
    expect(strayItems(de, 'de', [part('links', E)], answered)).toBe('Links (Ziel nicht gefunden)')
    expect(strayItems(de, 'de', [part('links', [E, F])], answered)).toBe('Links (2 Ziele nicht gefunden)')
    expect(strayItems(de, 'de', [part('links', [E, A, F])], answered)).toBe(
      'Links (Page: Harbour, 2 Ziele nicht gefunden)',
    )
    expect(strayItems(de, 'de', [part('links', [G, A, B, C, D])], answered)).toBe(
      'Links (Page: Harbour, Page: Quay, plan.pdf und 1 weitere, Ziel nicht gefunden)',
    )
  })

  it('names the entry an internal link leads to', () => {
    expect(strayItems(en, 'en', [part('more', { type: 'internal', id: A, hash: 'top' })], titles)).toBe(
      'More (Page: Harbour)',
    )
    expect(strayItems(en, 'en', [part('more', [{ type: 'internal', id: A }, B])], titles)).toBe(
      'More (Page: Harbour, Page: Quay)',
    )
    expect(strayItems(en, 'en', [part('more', { type: 'external', url: 'https://example.test' })], titles)).toBe(
      'More (several values)',
    )
  })

  it('names a value deeper in a field with the way to it', () => {
    expect(strayItems(en, 'en', [{ ...part('openAt', '9'), within: ['days', 1, 'openAt'] }])).toBe(
      'Days › Row 2 › Open At “9”',
    )
  })

  it('names a slot by its blocks and joins several values', () => {
    expect(strayItems(en, 'en', [part('aside', [{}, {}], 'slot'), part('size', 3)])).toBe('Aside (2 blocks), Size (3)')
  })
})

describe('strayCopy', () => {
  it('gives the whole text, markup as words, a file by its name and the values of a block under their names', () => {
    expect(strayCopy(part('text', 'a'.repeat(60)), context)).toBe('a'.repeat(60))
    expect(strayCopy(part('text', '<p>One</p><p>Two</p>'), context)).toBe('One\nTwo')
    expect(strayCopy(part('picture', ID), context)).toBe('harbour.jpg')
    expect(
      strayCopy(part('banner', { id: 'a', type: 'banner', props: { text: 'Closed today' } }, 'type'), context),
    ).toMatch(/Banner[\s\S]*Closed today/)
  })

  it('names every entry of a list, and every link with its target', () => {
    const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0f52-4d0e-9f56-0a5b2f6f3a11`)
    const titled = (titles: Record<string, string>) => ({ ...context, titleOf: (id: string) => titles[id] })
    expect(strayCopy(part('links', [A, B, ID, A]), titled({ [A!]: 'Harbour', [B!]: 'Quay', [ID]: 'Pier' }))).toBe(
      'Harbour, Quay, Pier, Harbour',
    )
    expect(strayCopy(part('links', [A, B]), titled({ [A!]: 'target not found', [B!]: 'target not found' }))).toBe(
      '2 targets not found',
    )
    expect(strayCopy(part('links', [A, B]), titled({}))).toBe('2 items')
    expect(
      strayCopy(
        part('links', [
          { type: 'internal', id: A },
          { type: 'internal', id: B, label: 'More' },
        ]),
        titled({ [A!]: 'Harbour', [B!]: 'Quay' }),
      ),
    ).toBe('1. Harbour\n2. Quay, More')
  })

  it('copies only the names a list of entries has', () => {
    const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0f52-4d0e-9f56-0a5b2f6f3a11`)
    const nameOf = (id: string) => (id === A ? 'Harbour' : undefined)
    expect(copiedNames(part('links', [B, A]), nameOf)).toBe('Harbour')
    expect(copiedNames(part('links', 'text'), nameOf)).toBeUndefined()
    expect(isUnnamed(part('links', [B, { type: 'internal', id: B }]), nameOf)).toBe(true)
    expect(isUnnamed(part('links', { type: 'internal', id: B, label: 'More' }), nameOf)).toBe(false)
    expect(isUnnamed(part('links', [A, B]), nameOf)).toBe(false)
    expect(isUnnamed(part('links', 'text'), nameOf)).toBe(false)
  })

  it('collects the ids whose names it needs once', () => {
    expect(strayIds([part('picture', ID), part('pictures', [ID, 'x']), part('text', 'y')])).toEqual([ID])
  })

  it('finds the references inside objects, but not the ids of rows and blocks', () => {
    const [link, ref, row, block] = ['1', '2', '3', '4'].map((c) => `${c.repeat(8)}-0f52-4d0e-9f56-0a5b2f6f3a11`)
    expect(
      strayIds([
        part('more', { type: 'internal', id: link }),
        part('rows', [{ id: row, picture: ref }]),
        part('banner', { id: block, type: 'banner', props: {} }, 'type'),
      ]),
    ).toEqual([link, ref])
  })
})

describe('strayNote', () => {
  it('says what goes and when, then why, and what to do, without the cause in the heading', () => {
    expect(strayNote(de, 'de', [part('kicker', 'Neu')], { atBlock: true, after: 'den Blöcken' })).toEqual({
      title: 'Hinweis zu einer gespeicherten Angabe',
      text: {
        message:
          'Nach einer Änderung an den Blöcken entfällt diese Angabe beim Speichern. Der Block kennt sie nicht mehr.',
        fix: 'Was davon gebraucht wird, vor dem Speichern in einem anderen Feld eintragen oder auswählen.',
      },
    })
    expect(strayNote(de, 'de', [part('kicker', 'Neu'), part('size', 1)], { atBlock: false }).text).toMatchObject({
      message: 'Beim Speichern entfallen diese Angaben. Es gibt kein Feld mehr dafür.',
    })
  })

  it('says of a block whose type is gone that it blocks the save', () => {
    expect(strayNote(de, 'de', [part('banner', {}, 'type')], { atBlock: true, after: 'den Blöcken' })).toMatchObject({
      title: 'Die Blöcke lassen sich nicht speichern',
      text: { message: 'Die Website kennt den Typ dieses Blocks nicht mehr.' },
    })
    expect(strayNote(de, 'de', [part('banner', {}, 'type')], { atBlock: true })).toMatchObject({
      title: 'Der Eintrag lässt sich nicht speichern',
    })
  })

  it('heads the notice about members of the value of a field with the label of that field', () => {
    expect(strayNote(de, 'de', [part('icon', 'arrow')], { atBlock: false, field: 'Call to action' }).title).toBe(
      'Hinweis zu „Call to action“',
    )
    expect(
      strayNote(en, 'en', [part('icon', 'arrow'), part('size', 1)], { atBlock: false, field: 'Button', viewed: true })
        .title,
    ).toBe('About “Button”')
  })

  it('names only the cause where nothing can be changed', () => {
    const viewed = (parts: StrayPart[], atBlock: boolean) =>
      strayNote(de, 'de', parts, { atBlock, after: 'den Blöcken', viewed: true })
    expect(viewed([part('kicker', 'Neu')], true).text).toBe('Der Block kennt diese Angabe nicht mehr.')
    expect(viewed([part('kicker', 'Neu'), part('size', 1)], false).text).toBe(
      'Für diese Angaben gibt es kein Feld mehr.',
    )
    expect(viewed([part('banner', {}, 'type')], true)).toEqual({
      title: 'Hinweis zu diesem Block',
      text: 'Die Website kennt den Typ dieses Blocks nicht mehr.',
    })
  })
})

describe('strayPlaces', () => {
  it('groups the values by the block or row that holds them, in the order of the form', () => {
    const body = [
      { id: 'a', type: 'card', props: { size: 1, old: 2 } },
      { id: 'b', type: 'banner' },
    ]
    const stray = (at: number, name: string, value: unknown, kind: StrayPart['kind'] = 'field') => ({
      path: [],
      pointer: '',
      holder: `/body/${at}`,
      block: null,
      at: [],
      within: [name],
      name,
      value,
      kind,
    })
    const places = strayPlaces(
      en,
      'en',
      [stray(1, 'banner', body[1], 'type'), stray(0, 'size', 1), stray(0, 'old', 2)],
      { body },
      {
        fields: { body: { type: 'json', required: false, unique: false } },
        blocks: [{ name: 'card', label: 'Card', fields: {} }],
      },
    )
    expect(places.map(({ gone, place, items }) => [gone, place, items])).toEqual([
      [false, 'Card (position 1)', 'Size (1), Old (2)'],
      [true, 'Banner (position 2)', expect.any(String)],
    ])
  })
})
