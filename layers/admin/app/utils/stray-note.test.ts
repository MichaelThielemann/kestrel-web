import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { strayCopy, strayIds, strayItems, strayNote, strayPlaces, type StrayPart } from './stray-note'

const en = catalogTranslate('en')
const de = catalogTranslate('de')
const ID = '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11'
const part = (name: string, value: unknown, kind: StrayPart['kind'] = 'field'): StrayPart => ({ name, value, kind, within: [name] })
const context = { t: en, lang: 'en', fields: {}, blocksField: '', blocks: [], titleOf: (id: string) => (id === ID ? 'harbour.jpg' : '') }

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
    expect(strayItems(en, 'en', [part('target', '9b2d0f3a-1c4e-4a8b-9d6f-2e7a5c1b0d42')], () => undefined)).toBe('Target (file or entry)')
  })

  it('names a value deeper in a field with the way to it', () => {
    expect(strayItems(en, 'en', [{ ...part('openAt', '9'), within: ['days', 1, 'openAt'] }])).toBe('Days › Row 2 › Open At “9”')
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
    expect(strayCopy(part('banner', { id: 'a', type: 'banner', props: { text: 'Closed today' } }, 'type'), context)).toMatch(/Banner[\s\S]*Closed today/)
  })

  it('collects the ids whose names it needs once', () => {
    expect(strayIds([part('picture', ID), part('pictures', [ID, 'x']), part('text', 'y')])).toEqual([ID])
  })
})

describe('strayNote', () => {
  it('says what goes and when, then why, and what to do, without the cause in the heading', () => {
    expect(strayNote(de, 'de', [part('kicker', 'Neu')], { atBlock: true, after: 'den Blöcken' })).toEqual({
      title: 'Hinweis zu einer gespeicherten Angabe',
      text: { message: 'Nach einer Änderung an den Blöcken entfällt diese Angabe beim Speichern. Der Block kennt sie nicht mehr.', fix: 'Was davon gebraucht wird, vor dem Speichern in einem anderen Feld eintragen oder auswählen.' },
    })
    expect(strayNote(de, 'de', [part('kicker', 'Neu'), part('size', 1)], { atBlock: false }).text).toMatchObject({ message: 'Beim Speichern entfallen diese Angaben. Es gibt kein Feld mehr dafür.' })
  })

  it('says of a block whose type is gone that it blocks the save', () => {
    expect(strayNote(de, 'de', [part('banner', {}, 'type')], { atBlock: true, after: 'den Blöcken' })).toMatchObject({ title: 'Die Blöcke lassen sich nicht speichern', text: { message: 'Die Website kennt den Typ dieses Blocks nicht mehr.' } })
    expect(strayNote(de, 'de', [part('banner', {}, 'type')], { atBlock: true })).toMatchObject({ title: 'Der Eintrag lässt sich nicht speichern' })
  })

  it('heads the notice about members of the value of a field with the label of that field', () => {
    expect(strayNote(de, 'de', [part('icon', 'arrow')], { atBlock: false, field: 'Call to action' }).title).toBe('Hinweis zu „Call to action“')
    expect(strayNote(en, 'en', [part('icon', 'arrow'), part('size', 1)], { atBlock: false, field: 'Button', viewed: true }).title).toBe('About “Button”')
  })

  it('names only the cause where nothing can be changed', () => {
    const viewed = (parts: StrayPart[], atBlock: boolean) => strayNote(de, 'de', parts, { atBlock, after: 'den Blöcken', viewed: true })
    expect(viewed([part('kicker', 'Neu')], true).text).toBe('Der Block kennt diese Angabe nicht mehr.')
    expect(viewed([part('kicker', 'Neu'), part('size', 1)], false).text).toBe('Für diese Angaben gibt es kein Feld mehr.')
    expect(viewed([part('banner', {}, 'type')], true)).toEqual({ title: 'Hinweis zu diesem Block', text: 'Die Website kennt den Typ dieses Blocks nicht mehr.' })
  })
})

describe('strayPlaces', () => {
  it('groups the values by the block or row that holds them, in the order of the form', () => {
    const body = [{ id: 'a', type: 'card', props: { size: 1, old: 2 } }, { id: 'b', type: 'banner' }]
    const stray = (at: number, name: string, value: unknown, kind: StrayPart['kind'] = 'field') => ({ path: [], pointer: '', holder: `/body/${at}`, block: null, at: [], within: [name], name, value, kind })
    const places = strayPlaces(en, 'en', [stray(1, 'banner', body[1], 'type'), stray(0, 'size', 1), stray(0, 'old', 2)], { body }, { fields: { body: { type: 'json', required: false, unique: false } }, blocks: [{ name: 'card', label: 'Card', fields: {} }] })
    expect(places.map(({ gone, place, items }) => [gone, place, items])).toEqual([[false, 'Card (position 1)', 'Size (1), Old (2)'], [true, 'Banner (position 2)', expect.any(String)]])
  })
})
