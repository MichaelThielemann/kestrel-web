import { describe, expect, it } from 'vitest'
import {
  CORRECTION_CHANGES,
  correctFolder,
  correctName,
  correctRedirectAddress,
} from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { translate } from '../i18n/translate'
import { de as german } from '../i18n/de'
import { en as english } from '../i18n/en'
import { correctionText, correctionsNotice, correctionsOf, visibleName, withoutCorrections } from './corrections'

const de = (key: string, params?: Record<string, unknown>) => translate(german, english, key, params)
const en = (key: string, params?: Record<string, unknown>) => translate(english, english, key, params)

describe('correctionText', () => {
  it.each([
    ['white space at the edges', ' max ', 'Leerzeichen entfernt.', 'Spaces removed.'],
    [
      'one control character',
      'ma\u0007x',
      'U+0007 entfernt, es lässt sich nicht speichern.',
      'Removed U+0007, which cannot be stored.',
    ],
    [
      'control characters that have a name',
      'm\u0000a\tx\u0007',
      'Nullzeichen, Tabulator, U+0007 entfernt, sie lassen sich nicht speichern.',
      'Removed null character, tab, U+0007, which cannot be stored.',
    ],
    [
      'letters in another Unicode form',
      'A\u0308nne',
      'Buchstaben in die Standardform gebracht, das Aussehen bleibt gleich.',
      'Letters changed to the standard form; they look the same.',
    ],
    [
      'several at once',
      ' ma\u0007x',
      'Leerzeichen entfernt. U+0007 entfernt, es lässt sich nicht speichern.',
      'Spaces removed. Removed U+0007, which cannot be stored.',
    ],
  ])('says what changed in a name: %s', (_case, given, inGerman, inEnglish) => {
    expect(correctionText(de, 'de', correctName(given))).toBe(inGerman)
    expect(correctionText(en, 'en', correctName(given))).toBe(inEnglish)
  })

  it('says of removed spaces what the address field of an entry says', () => {
    for (const texts of [german, english])
      expect(texts['corrections.edgeWhiteSpace']).toBe(texts['field.slug.spacesRemoved'])
  })

  it('says nothing about a value that stays', () => {
    expect(correctionText(de, 'de', correctName('max'))).toBeNull()
  })

  it.each([
    ['from', 'alt', 'Schrägstrich am Anfang ergänzt.'],
    ['from', '/alt/', 'Schrägstrich am Ende entfernt.'],
    ['from', 'alt//', 'Schrägstrich am Anfang ergänzt. Schrägstrich am Ende entfernt.'],
    ['to', 'neu', 'Schrägstrich am Anfang ergänzt.'],
  ] as const)('says which slash of the address %s %j changed', (part, given, text) => {
    const corrected = correctRedirectAddress(given, part)
    expect(correctionText(de, 'de', corrected, { kind: part, given, stored: corrected.value })).toBe(text)
  })

  it('names the form of a folder and of an address whose sent value is not known', () => {
    expect(correctionText(de, 'de', correctFolder('/a//b/'), { kind: 'folder' })).toBe(
      'Überzählige Schrägstriche entfernt.',
    )
    expect(correctionText(de, 'de', { changes: ['address-form'] }, { kind: 'from' })).toBe(
      'Schrägstriche am Rand angepasst.',
    )
    expect(correctionText(de, 'de', { changes: ['address-form'] })).toBe('In die gespeicherte Form gebracht.')
  })

  it.each([
    [
      'its length',
      { given: `${'N'.repeat(230)}-2026.png` },
      'Name gekürzt, weil er zu lang war.',
      'Name shortened because it was too long.',
    ],
    [
      'letters that take more room',
      { given: `${'ф'.repeat(120)}.png` },
      'Name gekürzt, weil er zu lang war. Buchstaben außerhalb von a–z brauchen mehr Platz.',
      'Name shortened because it was too long. Letters outside a–z take more room.',
    ],
    [
      'such a letter in its decomposed form',
      { given: `${'a\u0308'.repeat(120)}.png` },
      'Name gekürzt, weil er zu lang war. Buchstaben außerhalb von a–z brauchen mehr Platz.',
      'Name shortened because it was too long. Letters outside a–z take more room.',
    ],
    [
      'such letters where only the stored name is known',
      { stored: `${'会'.repeat(65)}.png` },
      'Name gekürzt, weil er zu lang war. Buchstaben außerhalb von a–z brauchen mehr Platz.',
      'Name shortened because it was too long. Letters outside a–z take more room.',
    ],
    [
      'nothing more where no name is known',
      {},
      'Name gekürzt, weil er zu lang war.',
      'Name shortened because it was too long.',
    ],
  ])('names the cause a file name was shortened for: %s', (_case, from, inGerman, inEnglish) => {
    expect(correctionText(de, 'de', { changes: ['shortened'] }, from)).toBe(inGerman)
    expect(correctionText(en, 'en', { changes: ['shortened'] }, from)).toBe(inEnglish)
  })

  it('names what cleaning took out of a text, how often, and how much more there was', () => {
    const removed = [
      { element: 'script', count: 1 },
      { element: 'p', attribute: 'onclick', count: 3 },
    ]
    const answer = (markup: object) => ({
      _corrected: { corrections: [{ path: '/body/0/props/html', changes: ['disallowed-markup'], markup }], total: 1 },
    })
    const textOf = (t: typeof de, lang: string, markup: object) => {
      const [correction] = correctionsOf(answer(markup))?.corrections ?? []
      return correction && correctionText(t, lang, correction)
    }
    expect(textOf(de, 'de', { removed, total: 4 })).toBe('4\u00a0Skripte entfernt.')
    expect(textOf(en, 'en', { removed, total: 4 })).toBe('Removed: 4\u00a0scripts.')
    const many = Array.from({ length: 16 }, (_, n) => ({ element: `x-${n}`, count: 1 }))
    expect(textOf(de, 'de', { removed: many, total: 40 })).toBe(
      'HTML (x-0, x-1, x-2, x-3, x-4, …) und 24 weitere entfernt.',
    )
    expect(textOf(de, 'de', { removed: [{ element: 7 }], total: 'x' })).toBe('Nicht erlaubte Inhalte entfernt.')
  })

  it.each([
    [
      [
        { element: 'iframe', count: 2 },
        { element: 'svg', count: 1 },
      ],
      '3\u00a0eingebettete Inhalte entfernt.',
    ],
    [
      [
        { element: 'a', attribute: 'href', count: 1 },
        { element: 'img', attribute: 'src', count: 2 },
      ],
      '2\u00a0Bilder, 1\u00a0Link entfernt.',
    ],
    [
      [
        { element: 'h2', attribute: 'id', count: 2 },
        { element: 'p', attribute: 'style', count: 3 },
        { element: 'style', count: 1 },
      ],
      'Formatierung (Gestaltung), 2\u00a0Anker entfernt.',
    ],
    [
      [
        { element: 'ol', attribute: 'reversed', count: 1 },
        { element: 'li', attribute: 'value', count: 4 },
      ],
      'Formatierung (Rückwärtszählung, Nummer eines einzelnen Punkts) entfernt.',
    ],
    [
      [
        { element: 'section', count: 1 },
        { element: 'p', attribute: 'data-note', count: 1 },
      ],
      'HTML (section, data-note) entfernt.',
    ],
  ])('uses the words of an editor for what a text lost: %j', (removed, text) => {
    const total = removed.reduce((sum, { count }) => sum + count, 0)
    expect(correctionText(de, 'de', { changes: ['disallowed-markup'], markup: { removed, total } })).toBe(text)
  })

  it('names the elements and attributes of a file as they stand in it', () => {
    const removed = [
      { element: 'script', count: 1 },
      { element: 'rect', attribute: 'onclick', count: 3 },
    ]
    expect(
      correctionText(de, 'de', { changes: ['disallowed-markup'], markup: { removed, total: 9 } }, { kind: 'file' }),
    ).toBe('Nicht erlaubten Code entfernt: <script>, onclick in <rect> (3-mal) und 5 weitere.')
    expect(correctionText(en, 'en', { changes: ['disallowed-markup'] }, { kind: 'file' })).toBe(
      'Disallowed code removed.',
    )
  })

  it('has words for every change in both languages', () => {
    for (const change of CORRECTION_CHANGES) {
      for (const [t, lang] of [
        [de, 'de'],
        [en, 'en'],
      ] as const)
        expect(correctionText(t, lang, { changes: [change], removed: ['U+0007'] })).toMatch(/^[A-ZÄÖÜ][^{}]*\.$/)
    }
  })
})

describe('correctionsOf', () => {
  it('reads the member of an answer and nothing else', () => {
    const corrections = {
      corrections: [{ path: '/username', written: 'max', changes: ['edge-white-space'] }],
      total: 1,
    }
    expect(correctionsOf({ id: 'u1', _corrected: corrections })).toEqual(corrections)
    for (const answer of [
      undefined,
      null,
      'x',
      {},
      { _corrected: null },
      { _corrected: { corrections: 'x', total: 1 } },
      { _corrected: { corrections: [], total: 0 } },
    ])
      expect(correctionsOf(answer)).toBeNull()
  })

  it('leaves out an entry of another shape and a change this version does not know', () => {
    expect(
      correctionsOf({
        _corrected: { corrections: [{ path: 3 }, { path: '/a', changes: ['later', 'shortened'] }], total: 2 },
      }),
    ).toEqual({ corrections: [{ path: '/a', changes: ['shortened'] }], total: 2 })
  })
})

describe('visibleName', () => {
  it('shows each control character by its code point and leaves every other name as it is', () => {
    expect(visibleName('ma\u0007x\u0000')).toBe('ma[U+0007]x[U+0000]')
    expect(visibleName('Jörg Müller')).toBe('Jörg Müller')
  })
})

describe('correctionsNotice', () => {
  const at = (path: string) => ({ path, written: 'x', changes: ['edge-white-space' as const] })

  it('leads to each place, names the first ones and says how many more there are', () => {
    const notice = correctionsNotice(
      de,
      'de',
      { corrections: [at('/title'), at('/lead'), at('/body'), at('/end')], total: 60 },
      ({ path }) => ({ label: path.slice(1), pointer: path }),
    )
    expect(notice).toEqual({
      message: 'Beim Speichern angepasst:',
      lines: [
        'title: Leerzeichen entfernt.',
        'lead: Leerzeichen entfernt.',
        'body: Leerzeichen entfernt.',
        'und 57 weitere',
      ],
      places: [
        { label: 'title', pointer: '/title' },
        { label: 'lead', pointer: '/lead' },
        { label: 'body', pointer: '/body' },
      ],
    })
  })
})

it('takes the corrections out of an answer that becomes a form, and leaves any other answer as it is', () => {
  const plain = { id: 'a' }
  expect(withoutCorrections(plain)).toBe(plain)
  expect(withoutCorrections({ id: 'a', _corrected: { corrections: [], total: 0 } })).toEqual({ id: 'a' })
})
