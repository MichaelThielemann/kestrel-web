import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../../i18n/__fixtures__/catalog-translate'
import { partsOf } from '../display-text'
import { deletionQuestion, removalQuestion, type Removal, type RemovalCause } from '../questions'
import type { RichtextLoss } from '../richtext-loss'
import { NO_LOSS } from './gone-content'
import { cleanedFix, removedItems, storedNote, type StoredTextState, type TextHolder } from './stored-note'

const t = catalogTranslate('de')
type Given = Omit<Partial<RichtextLoss>, 'pictures' | 'links'> & { pictures?: string[]; links?: string[] }
const loss = ({ pictures = [], links = [], ...more }: Given): RichtextLoss => ({
  ...NO_LOSS,
  ...more,
  pictures: pictures.map((alt) => ({ alt })),
  links: links.map((text) => ({ text, address: `ftp://example.test/${text.toLowerCase()}` })),
})
const said = (more: Given, state: StoredTextState, holder?: TextHolder) => {
  const { title, text } = storedNote(t, loss(more), state, holder)
  const parts = partsOf(text)
  return [
    title,
    ...(parts.blocks ?? [parts]).flatMap(({ message, fix }) => [
      message.replaceAll('\u00a0', ' '),
      ...(fix === undefined ? [] : [`fix: ${fix}`]),
    ]),
  ]
}

describe('storedNote', () => {
  it('says what goes when the text is changed, how much of it and what stays', () => {
    expect(said({ pictures: ['Hafen'], tables: 1 }, 'stored')).toEqual([
      'Nur Text möglich',
      'Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Bild („Hafen“), 1 Tabelle.',
      'Die Wörter der Tabelle bleiben, eine Zeile je Absatz.',
      'fix: Falls es ein Bildfeld gibt, das Bild dort hochladen oder aus der Mediathek wählen.',
    ])
  })

  it('puts the fix last, whatever else there is to say', () => {
    const lines = said({ pictures: ['Hafen'], tables: 1, links: ['Preise'] }, 'edited')
    expect(lines).toHaveLength(5)
    expect(lines.at(-1)).toBe('fix: Die Änderung an diesem Text rückgängig machen.')
  })

  it('says how to keep it once the text was changed, and that the words stay only while they do', () => {
    expect(said({ tables: 2 }, 'edited')).toEqual([
      'Nur Text möglich',
      'Beim Speichern entfällt: 2 Tabellen.',
      'Die Wörter der Tabellen bleiben, eine Zeile je Absatz.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
    ])
    expect(said({ tables: 2 }, 'reworded')).toEqual([
      'Nur Text möglich',
      'Beim Speichern entfällt: 2 Tabellen.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
    ])
    expect(said({ formats: ['richtext.bold'] }, 'edited')).toEqual([
      'Hinweis zur Formatierung',
      'Beim Speichern entfällt folgende Formatierung: Fett. Der Editor kann sie hier nicht behalten. Die Wörter bleiben erhalten.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
    ])
    expect(said({ formats: ['richtext.bold'] }, 'reworded')).toEqual([
      'Hinweis zur Formatierung',
      'Beim Speichern entfällt folgende Formatierung: Fett. Der Editor kann sie hier nicht behalten.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
    ])
  })

  it('names what is not shown to someone who may not change the text, and no save', () => {
    expect(
      said({ pictures: [''], tables: 1, formats: ['richtext.bold'], links: ['Preise'], anchors: 1 }, 'viewed'),
    ).toEqual([
      'Hier nicht zu sehen',
      'Gespeichert: 1 Bild ohne Alternativtext, 1 Tabelle, Formatierung (Fett), 1 Link („Preise“ zu ftp://example.test/preise), 1 Anker.',
      'Die Wörter der Tabelle stehen hier, eine Zeile je Absatz.',
    ])
    expect(said({ alignment: true }, 'viewed')).toEqual([
      'Hinweis zur Formatierung',
      'Dieser Text enthält Ausrichtungen, die in Texten nicht erlaubt sind.',
    ])
  })

  it('names an anchor on its own and what follows from it', () => {
    expect(said({ anchors: 1 }, 'edited')).toEqual([
      'Hinweis zu den Ankern',
      'Beim Speichern entfällt: 1 Anker. Der Editor kann ihn hier nicht behalten. Links dorthin springen nicht mehr.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
    ])
    expect(said({ anchors: 2, formats: ['richtext.loss.format.look'] }, 'stored')).toEqual([
      'Hinweis zur Formatierung',
      'Nach einer Änderung an diesem Text entfällt beim Speichern: Formatierung (Gestaltung), 2 Anker. Der Editor kann sie hier nicht behalten. Links dorthin springen nicht mehr.',
    ])
  })

  it('names formats alone without a fix while nothing was changed', () => {
    expect(
      said({ formats: ['richtext.heading3', 'richtext.loss.format.small', 'richtext.heading3'] }, 'stored'),
    ).toEqual([
      'Hinweis zur Formatierung',
      'Nach einer Änderung an diesem Text entfällt beim Speichern folgende Formatierung: Überschrift 3, Kleine Schrift. Der Editor kann sie hier nicht behalten. Die Wörter bleiben erhalten.',
    ])
  })

  it('names a link by its words and its address before it says why it goes and what to do', () => {
    const fix = 'fix: Den Link mit einer Adresse neu setzen, die mit https:// beginnt.'
    expect(said({ links: ['Preise'] }, 'stored')).toEqual([
      'Hinweis zu den Links',
      'Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Link („Preise“ zu ftp://example.test/preise).',
      'Die Adresse kann nicht gespeichert werden. Die Wörter bleiben erhalten.',
      fix,
    ])
    expect(said({ links: ['Preise', 'Plan'] }, 'edited')).toEqual([
      'Hinweis zu den Links',
      'Beim Speichern entfällt: 2 Links („Preise“ zu ftp://example.test/preise, „Plan“ zu ftp://example.test/plan).',
      'Die Adressen können nicht gespeichert werden. Die Wörter bleiben erhalten.',
      'fix: Die Links mit Adressen neu setzen, die mit https:// beginnen.',
    ])
    expect(said({ links: ['Preise'] }, 'reworded')).toEqual([
      'Hinweis zu den Links',
      'Beim Speichern entfällt: 1 Link („Preise“ zu ftp://example.test/preise).',
      'Die Adresse kann nicht gespeichert werden.',
      fix,
    ])
    expect(said({ pictures: ['Hafen'], links: ['Preise'] }, 'stored').at(-1)).toBe(
      `fix: Falls es ein Bildfeld gibt, das Bild dort hochladen oder aus der Mediathek wählen. ${fix.slice(5)}`,
    )
  })

  const link = 'fix: Den Link mit einer Adresse neu setzen, die mit https:// beginnt.'
  const own = 'fix: Benötigtes in einen passenden Block übernehmen.'

  it('names what no text may hold apart from what the editor cannot keep', () => {
    expect(said({ cleaned: [{ kind: 'script' }] }, 'stored')).toEqual([
      'Nicht erlaubte Inhalte',
      'Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Skript.',
      own,
    ])
    expect(said({ cleaned: [{ kind: 'script' }], tables: 1 }, 'edited')).toEqual([
      'Nur Text möglich',
      'Beim Speichern entfällt: 1 Tabelle.',
      'Die Wörter der Tabelle bleiben, eine Zeile je Absatz.',
      'fix: Die Änderung an diesem Text rückgängig machen.',
      'Beim Speichern entfällt: 1 Skript. Diese Inhalte sind in Texten nicht erlaubt.',
      own,
    ])
    expect(said({ cleaned: [{ kind: 'embed' }] }, 'viewed')).toEqual([
      'Hier nicht zu sehen',
      'Gespeichert: 1 eingebetteter Inhalt.',
    ])
  })

  it('says of an unchanged text in a block or a row which change takes it out, or that the next save does', () => {
    const cleaning = loss({ cleaned: [{ kind: 'script' }], links: ['Preise'], anchors: 1 })
    const both = { cleaned: cleaning.cleaned, links: ['Preise'], anchors: 2 }
    const editor = [
      'Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Anker. Der Editor kann ihn hier nicht behalten. Links dorthin springen nicht mehr.',
    ]
    const items =
      '1 Link („Preise“ zu ftp://example.test/preise), 1 Anker, 1 Skript. Diese Inhalte sind in Texten nicht erlaubt. Links dorthin springen nicht mehr.'
    expect(said(both, 'stored', { cleaning, after: 'den Blöcken' })).toEqual([
      'Nicht erlaubte Inhalte',
      ...editor,
      `Nach einer Änderung an den Blöcken entfällt beim Speichern: ${items}`,
      `${link} ${own.slice(5)}`,
    ])
    expect(said(both, 'stored', { cleaning })).toEqual([
      'Nicht erlaubte Inhalte',
      ...editor,
      `Beim Speichern entfällt: ${items}`,
      `${link} ${own.slice(5)}`,
    ])
    expect(said(both, 'edited', { cleaning, after: 'den Blöcken' })[1]).toMatch(/^Beim Speichern entfällt: /)
    expect(said({ links: ['Preise'] }, 'stored', { cleaning: loss({ links: ['Preise'] }) })).toEqual([
      'Nicht erlaubte Inhalte',
      'Beim Speichern entfällt: 1 Link („Preise“ zu ftp://example.test/preise).',
      link,
    ])
  })
})

describe('storedNote, about alignment', () => {
  const cleaning = loss({ alignment: true })

  it('says which change takes a stored alignment out, with nothing to do about it', () => {
    expect(said({ alignment: true }, 'stored', { cleaning, after: 'den Blöcken' })).toEqual([
      'Nicht erlaubte Inhalte',
      'Nach einer Änderung an den Blöcken entfällt beim Speichern: Ausrichtung.',
    ])
    expect(said({ alignment: true }, 'stored', { cleaning })).toEqual([
      'Nicht erlaubte Inhalte',
      'Beim Speichern entfällt: Ausrichtung.',
    ])
    expect(said({ alignment: true }, 'stored')).toEqual([
      'Nicht erlaubte Inhalte',
      'Nach einer Änderung an diesem Text entfällt beim Speichern: Ausrichtung.',
    ])
    expect(said({ alignment: true, tables: 1 }, 'edited').at(-1)).toBe(
      'Beim Speichern entfällt: Ausrichtung. Diese Inhalte sind in Texten nicht erlaubt.',
    )
  })
})

describe('the heading of storedNote', () => {
  const script = [{ kind: 'script' as const }]

  it.each<[string, Given, string]>([
    ['links and a script', { links: ['Preise'], cleaned: script }, 'Nicht erlaubte Inhalte'],
    ['links and an alignment', { links: ['Preise'], alignment: true }, 'Nicht erlaubte Inhalte'],
    ['formats and a script', { formats: ['richtext.bold'], cleaned: script }, 'Nicht erlaubte Inhalte'],
    ['formats and an alignment', { formats: ['richtext.bold'], alignment: true }, 'Hinweis zur Formatierung'],
    ['an anchor and a script', { anchors: 1, cleaned: script }, 'Nicht erlaubte Inhalte'],
    ['links alone', { links: ['Preise'] }, 'Hinweis zu den Links'],
    ['a table and a script', { tables: 1, cleaned: script }, 'Nur Text möglich'],
  ])('covers all that goes: %s', (_name, gone, title) => {
    expect(said(gone, 'edited')[0]).toBe(title)
  })
})

describe('cleanedFix', () => {
  const link = loss({ links: ['Preise'] })
  const script = loss({ cleaned: [{ kind: 'script' }] })

  it('says in one line what to do about all texts of an entry', () => {
    expect(cleanedFix(t, [link, link])).toBe('Die Links mit Adressen neu setzen, die mit https:// beginnen.')
    expect(cleanedFix(t, [script])).toBe('Benötigtes in einen passenden Block übernehmen.')
    expect(cleanedFix(t, [link, script])).toBe(
      'Links neu setzen, anderes Benötigtes in einen passenden Block übernehmen.',
    )
    expect(cleanedFix(t, [loss({ alignment: true })])).toBeUndefined()
  })

  it('names no block in an entry that has none', () => {
    expect(cleanedFix(t, [script], false)).toBe('Benötigtes vorher an anderer Stelle sichern.')
    expect(cleanedFix(t, [link, script], false)).toBe(
      'Links neu setzen, anderes Benötigtes vorher an anderer Stelle sichern.',
    )
    expect(partsOf(storedNote(t, script, 'stored', undefined, false).text)).toMatchObject({
      fix: 'Benötigtes vorher an anderer Stelle sichern.',
    })
  })
})

describe('removedItems', () => {
  it.each<[Given, string]>([
    [{ pictures: ['Hafen', '', ''] }, '3 Bilder („Hafen“, 2 ohne Alternativtext)'],
    [{ pictures: ['', ''] }, '2 Bilder ohne Alternativtext'],
    [{ pictures: ['a', 'b', 'c', 'd', 'e', 'f'] }, '6 Bilder („a“, „b“, „c“, „d“, „e“, …)'],
    [
      { pictures: ['Ein sehr langer Alternativtext, der alles beschreibt'] },
      '1 Bild („Ein sehr langer Alternativtext, der alle…“)',
    ],
    [
      { tables: 1, formats: ['richtext.bold', 'richtext.italic', 'richtext.bold'], links: ['Preise', ''], anchors: 1 },
      '1 Tabelle, Formatierung (Fett, Kursiv), 2 Links („Preise“ zu ftp://example.test/preise, ohne Text zu ftp://example.test/), 1 Anker',
    ],
    [
      { links: ['a', 'b', 'c', 'd', 'e', 'f'] },
      '6 Links („a“ zu ftp://example.test/a, „b“ zu ftp://example.test/b, „c“ zu ftp://example.test/c, „d“ zu ftp://example.test/d, „e“ zu ftp://example.test/e, …)',
    ],
    [{ cleaned: [{ kind: 'script' }, { kind: 'script' }], tables: 1 }, '1 Tabelle, 2 Skripte'],
    [
      { cleaned: [{ kind: 'embed', address: 'https://video.example/7' }, { kind: 'embed' }] },
      '2 eingebettete Inhalte (https://video.example/7, ohne Adresse)',
    ],
    [{ cleaned: [{ kind: 'embed' }] }, '1 eingebetteter Inhalt'],
    [
      { alignment: true, formats: ['richtext.loss.format.look'], cleaned: [{ kind: 'script' }] },
      'Formatierung (Gestaltung), Ausrichtung, 1 Skript',
    ],
    [
      {
        cleaned: [
          { kind: 'other', name: 'section' },
          { kind: 'other', name: 'data-note' },
          { kind: 'other', name: 'section' },
          { kind: 'cut' },
        ],
      },
      'HTML (section, data-note), Text hinter einem unvollständigen „<“',
    ],
  ])('names %o', (more, text) => {
    expect(removedItems(t, loss(more))).toBe(
      text.replace(/(\d) (?=Bild|Tabelle|Link|Anker|Skript|eingebettet)/g, '$1\u00a0'),
    )
  })

  it.each([
    [
      [{ alt: 'Hafen', link: 'https://example.test/hafen' }],
      '1\u00a0Bild („Hafen“ mit Link zu https://example.test/hafen)',
    ],
    [
      [{ alt: '', link: '/preise' }, { alt: '' }],
      '2\u00a0Bilder (ohne Alternativtext mit Link zu /preise, 1 ohne Alternativtext)',
    ],
    [[{ alt: 'Tor', link: 'kestrel:pages:8f14e45f' }], '1\u00a0Bild („Tor“ mit internem Link)'],
  ])('names the address a picture links to, but no id', (pictures, text) => {
    expect(removedItems(t, { ...NO_LOSS, pictures })).toBe(text)
  })
})

describe('removalQuestion', () => {
  const table = (n: number): Removal => ({ place: `Text ${n}`, items: '1 Tabelle', keepsWords: true })

  it('names the cause and what becomes of the previous version above the list of places', () => {
    const { title, text, warning, confirm, keep, harmless } = removalQuestion(
      t,
      Array.from({ length: 7 }, (_, i) => table(i + 1)),
      'versions',
    )
    expect([title, confirm, keep, harmless]).toEqual([
      'Gespeicherte Inhalte löschen?',
      'Löschen und speichern',
      'Weiter bearbeiten',
      undefined,
    ])
    expect(text).toBe(
      'Der Editor kann diese Inhalte nicht behalten. Die bisherige Fassung steht unter „Versionen“ und lässt sich von dort wiederherstellen.',
    )
    expect(warning).toEqual([
      'Beim Speichern entfällt:',
      [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `Text ${n}`, text: ': 1 Tabelle.' })),
      'Dabei entfallen keine Wörter.',
    ])
  })

  it('says from how many texts something goes where there are several', () => {
    const lead = (texts: number, publishing = false) =>
      removalQuestion(t, [table(1)], 'lost', { publishing, texts }).warning?.[0]
    expect(lead(32)).toBe('Beim Speichern entfallen Inhalte aus 32 Texten:')
    expect(lead(32, true)).toBe('Beim Veröffentlichen entfallen Inhalte aus 32 Texten:')
    expect(lead(1)).toBe('Beim Speichern entfällt:')
  })

  it('says that no words go only where that is true of every place', () => {
    const { text, warning } = removalQuestion(t, [table(1), { place: 'Text 2', items: '1 Bild' }], 'lost')
    expect(text).toBe(
      'Der Editor kann diese Inhalte nicht behalten. Die bisherige Fassung lässt sich danach nicht wiederherstellen.',
    )
    expect(warning).toEqual([
      'Beim Speichern entfällt:',
      [
        { name: 'Text 1', text: ': 1 Tabelle.' },
        { name: 'Text 2', text: ': 1 Bild.' },
      ],
    ])
  })

  it('says that the version a working copy leaves public cannot be restored later, where values without a field or content no text may hold go', () => {
    const copy = 'Die veröffentlichte Fassung ändert sich erst, wenn die Arbeitskopie veröffentlicht wird.'
    const parts = (total: number, keepsVersions?: boolean) =>
      deletionQuestion(t, 'de', { total, unhidden: 0, write: 'save', online: false, before: 'copy', keepsVersions })
        .text
    expect(parts(2)).toBe(`Für 2 Angaben gibt es kein Feld mehr. ${copy} Danach lässt sie sich nicht wiederherstellen.`)
    expect(parts(1)).toBe(`Für 1 Angabe gibt es kein Feld mehr. ${copy} Danach lässt sie sich nicht wiederherstellen.`)
    expect(parts(1, true)).toBe(`Für 1 Angabe gibt es kein Feld mehr. ${copy}`)
    expect(removalQuestion(t, [table(1)], 'copy', { causes: ['cleaned'] }).text).toBe(
      `Diese Inhalte sind in Texten nicht erlaubt. ${copy} Danach lässt sie sich nicht wiederherstellen.`,
    )
    expect(removalQuestion(t, [table(1)], 'copy', { causes: ['editor', 'cleaned'] }).text).toContain(
      'Danach lässt sie sich nicht wiederherstellen.',
    )
    expect(removalQuestion(t, [table(1)], 'copy').text).toBe(`Der Editor kann diese Inhalte nicht behalten. ${copy}`)
  })

  it('speaks of publishing, says once what follows and promises nothing it does not know', () => {
    const { text, warning, confirm } = removalQuestion(
      t,
      [
        { place: 'Text 1', items: '1 Anker', effect: 'Links entfallen.' },
        { place: 'Text 2', items: '1 Bild' },
        { place: 'Text 3', items: '1 Anker', effect: 'Links entfallen.' },
      ],
      null,
      { publishing: true },
    )
    expect(warning).toEqual([
      'Beim Veröffentlichen entfällt:',
      [
        { name: 'Text 1', text: ': 1 Anker.' },
        { name: 'Text 2', text: ': 1 Bild.' },
        { name: 'Text 3', text: ': 1 Anker.' },
      ],
      'Links entfallen.',
    ])
    expect(text).toBe('Der Editor kann diese Inhalte nicht behalten.')
    expect(confirm).toBe('Löschen und veröffentlichen')
  })

  it.each<[RemovalCause[], string]>([
    [['cleaned'], 'Diese Inhalte sind in Texten nicht erlaubt.'],
    [['editor', 'cleaned'], 'Der Editor kann das nicht behalten oder es ist in Texten nicht erlaubt.'],
  ])('gives the causes %j in one sentence', (causes, text) => {
    expect(removalQuestion(t, [table(1)], null, { causes }).text).toBe(text)
  })
})
