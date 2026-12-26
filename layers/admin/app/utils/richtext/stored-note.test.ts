import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../../i18n/__fixtures__/catalog-translate'
import { partsOf } from '../display-text'
import { removalQuestion, type Removal } from '../questions'
import type { RichtextLoss } from '../richtext-loss'
import { NO_LOSS } from './gone-content'
import { removedItems, storedNote, type StoredTextState } from './stored-note'

const t = catalogTranslate('de')
type Given = Omit<Partial<RichtextLoss>, 'pictures' | 'links'> & { pictures?: string[], links?: string[] }
const loss = ({ pictures = [], links = [], ...more }: Given): RichtextLoss => ({
  ...NO_LOSS, ...more, pictures: pictures.map((alt) => ({ alt })), links: links.map((text) => ({ text, address: `ftp://example.test/${text.toLowerCase()}` })),
})
const said = (more: Given, state: StoredTextState) => {
  const { title, text } = storedNote(t, loss(more), state)
  const parts = partsOf(text)
  return [title, ...(parts.blocks ?? [parts]).flatMap(({ message, fix }) => [message.replaceAll('\u00a0', ' '), ...(fix === undefined ? [] : [`fix: ${fix}`])])]
}

describe('storedNote', () => {
  it('says what goes when the text is changed, how much of it and what stays', () => {
    expect(said({ pictures: ['Hafen'], tables: 1 }, 'stored')).toEqual([
      'Nur Text möglich',
      'Nach einer Änderung entfällt beim Speichern: 1 Bild („Hafen“), 1 Tabelle.',
      'Die Wörter der Tabelle bleiben, eine Zeile je Absatz.',
      'fix: Falls es ein Bildfeld gibt, das Bild dort hochladen oder aus der Mediathek wählen.',
    ])
  })

  it('puts the fix last, whatever else there is to say', () => {
    const lines = said({ pictures: ['Hafen'], tables: 1, alignment: true, links: ['Preise'] }, 'edited')
    expect(lines).toHaveLength(6)
    expect(lines.at(-1)).toBe('fix: Die Änderung an diesem Text rückgängig machen.')
  })

  it('says how to keep it once the text was changed, and that the words stay only while they do', () => {
    expect(said({ tables: 2 }, 'edited')).toEqual(['Nur Text möglich', 'Beim Speichern entfällt: 2 Tabellen.', 'Die Wörter der Tabellen bleiben, eine Zeile je Absatz.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
    expect(said({ tables: 2 }, 'reworded')).toEqual(['Nur Text möglich', 'Beim Speichern entfällt: 2 Tabellen.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
    expect(said({ formats: ['richtext.bold'] }, 'edited')).toEqual(['Hinweis zur Formatierung', 'Beim Speichern entfällt folgende Formatierung: Fett. Der Editor kann sie hier nicht behalten. Die Wörter bleiben erhalten.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
    expect(said({ formats: ['richtext.bold'] }, 'reworded')).toEqual(['Hinweis zur Formatierung', 'Beim Speichern entfällt folgende Formatierung: Fett. Der Editor kann sie hier nicht behalten.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
  })

  it('names what is not shown to someone who may not change the text, and no save', () => {
    expect(said({ pictures: [''], tables: 1, formats: ['richtext.bold'], links: ['Preise'], anchors: 1 }, 'viewed')).toEqual([
      'Hier nicht zu sehen',
      'Gespeichert: 1 Bild ohne Alternativtext, 1 Tabelle, Formatierung (Fett), 1 Link („Preise“ zu ftp://example.test/preise), 1 Anker.',
      'Die Wörter der Tabelle stehen hier, eine Zeile je Absatz.',
    ])
    expect(said({ alignment: true }, 'viewed')).toEqual(['Hinweis zur Formatierung', expect.stringContaining('Ausrichtungen')])
  })

  it('names an anchor on its own and what follows from it', () => {
    expect(said({ anchors: 1 }, 'edited')).toEqual(['Hinweis zu den Ankern', 'Beim Speichern entfällt: 1 Anker. Der Editor kann ihn hier nicht behalten. Links dorthin springen nicht mehr.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
    expect(said({ anchors: 2, formats: ['richtext.loss.format.look'] }, 'stored')).toEqual(['Hinweis zur Formatierung', 'Nach einer Änderung entfällt beim Speichern: Formatierung (Gestaltung), 2 Anker. Der Editor kann sie hier nicht behalten. Links dorthin springen nicht mehr.'])
  })

  it('names formats alone without a fix while nothing was changed, and says that alignment stays', () => {
    expect(said({ formats: ['richtext.heading3', 'richtext.loss.format.small', 'richtext.heading3'] }, 'stored')).toEqual(['Hinweis zur Formatierung', 'Nach einer Änderung entfällt beim Speichern folgende Formatierung: Überschrift 3, Kleine Schrift. Der Editor kann sie hier nicht behalten. Die Wörter bleiben erhalten.'])
    expect(said({ alignment: true }, 'edited')).toEqual(['Hinweis zur Formatierung', expect.stringContaining('Ausrichtungen')])
  })

  it('names a link by its words and its address before it says why it goes and what to do', () => {
    const fix = 'fix: Den Link mit einer Adresse neu setzen, die mit https:// beginnt.'
    expect(said({ links: ['Preise'] }, 'stored')).toEqual(['Hinweis zu den Links', 'Nach einer Änderung entfällt beim Speichern: 1 Link („Preise“ zu ftp://example.test/preise).', 'Die Adresse kann nicht gespeichert werden. Die Wörter bleiben erhalten.', fix])
    expect(said({ links: ['Preise', 'Plan'] }, 'edited')).toEqual(['Hinweis zu den Links', 'Beim Speichern entfällt: 2 Links („Preise“ zu ftp://example.test/preise, „Plan“ zu ftp://example.test/plan).', 'Die Adressen können nicht gespeichert werden. Die Wörter bleiben erhalten.', 'fix: Die Links mit Adressen neu setzen, die mit https:// beginnen.'])
    expect(said({ links: ['Preise'] }, 'reworded')).toEqual(['Hinweis zu den Links', 'Beim Speichern entfällt: 1 Link („Preise“ zu ftp://example.test/preise).', 'Die Adresse kann nicht gespeichert werden.', fix])
    expect(said({ pictures: ['Hafen'], links: ['Preise'] }, 'stored').at(-1)).toBe(`fix: Falls es ein Bildfeld gibt, das Bild dort hochladen oder aus der Mediathek wählen. ${fix.slice(5)}`)
  })
})

describe('removedItems', () => {
  it.each<[Given, string]>([
    [{ pictures: ['Hafen', '', ''] }, '3 Bilder („Hafen“, 2 ohne Alternativtext)'],
    [{ pictures: ['', ''] }, '2 Bilder ohne Alternativtext'],
    [{ pictures: ['a', 'b', 'c', 'd', 'e', 'f'] }, '6 Bilder („a“, „b“, „c“, „d“, „e“, …)'],
    [{ pictures: ['Ein sehr langer Alternativtext, der alles beschreibt'] }, '1 Bild („Ein sehr langer Alternativtext, der alle…“)'],
    [{ tables: 1, formats: ['richtext.bold', 'richtext.italic', 'richtext.bold'], links: ['Preise', ''], anchors: 1 }, '1 Tabelle, Formatierung (Fett, Kursiv), 2 Links („Preise“ zu ftp://example.test/preise, ohne Text zu ftp://example.test/), 1 Anker'],
    [{ links: ['a', 'b', 'c', 'd', 'e', 'f'] }, '6 Links („a“ zu ftp://example.test/a, „b“ zu ftp://example.test/b, „c“ zu ftp://example.test/c, „d“ zu ftp://example.test/d, „e“ zu ftp://example.test/e, …)'],
  ])('names %o', (more, text) => {
    expect(removedItems(t, loss(more))).toBe(text.replace(/(\d) (?=Bild|Tabelle|Link|Anker)/g, '$1\u00a0'))
  })

  it.each([
    [[{ alt: 'Hafen', link: 'https://example.test/hafen' }], '1\u00a0Bild („Hafen“ mit Link zu https://example.test/hafen)'],
    [[{ alt: '', link: '/preise' }, { alt: '' }], '2\u00a0Bilder (ohne Alternativtext mit Link zu /preise, 1 ohne Alternativtext)'],
    [[{ alt: 'Tor', link: 'kestrel:pages:8f14e45f' }], '1\u00a0Bild („Tor“ mit internem Link)'],
  ])('names the address a picture links to, but no id', (pictures, text) => {
    expect(removedItems(t, { ...NO_LOSS, pictures })).toBe(text)
  })
})

describe('removalQuestion', () => {
  const table = (n: number): Removal => ({ place: `Text ${n}`, items: '1 Tabelle', keepsWords: true })

  it('names the cause and what becomes of the previous version above the list of places', () => {
    const { title, text, warning, confirm, keep, harmless } = removalQuestion(t, Array.from({ length: 7 }, (_, i) => table(i + 1)), 'versions')
    expect([title, confirm, keep, harmless]).toEqual(['Gespeicherte Inhalte entfernen?', 'Entfernen und speichern', 'Weiter bearbeiten', undefined])
    expect(text).toBe('Der Editor kann diese Inhalte nicht behalten. Die bisherige Fassung steht unter „Versionen“ und lässt sich von dort wiederherstellen.')
    expect(warning).toEqual(['Beim Speichern entfällt:', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `Text ${n}`, text: ': 1 Tabelle.' })), 'Dabei entfallen keine Wörter.'])
  })

  it('says that no words go only where that is true of every place', () => {
    const { text, warning } = removalQuestion(t, [table(1), { place: 'Text 2', items: '1 Bild' }], 'lost')
    expect(text).toBe('Der Editor kann diese Inhalte nicht behalten. Die bisherige Fassung lässt sich danach nicht wiederherstellen.')
    expect(warning).toEqual(['Beim Speichern entfällt:', [{ name: 'Text 1', text: ': 1 Tabelle.' }, { name: 'Text 2', text: ': 1 Bild.' }]])
  })

  it('says that the version a working copy leaves public cannot be restored later, where values without a field go', () => {
    const copy = 'Die veröffentlichte Fassung ändert sich erst, wenn die Arbeitskopie veröffentlicht wird.'
    expect(removalQuestion(t, [table(1)], 'copy', { cause: 'field_other' }).text).toBe(`Für diese Angaben gibt es kein Feld mehr. ${copy} Danach lässt sie sich nicht wiederherstellen.`)
    expect(removalQuestion(t, [table(1)], 'copy', { cause: 'field_one' }).text).toBe(`Für diese Angabe gibt es kein Feld mehr. ${copy} Danach lässt sie sich nicht wiederherstellen.`)
    expect(removalQuestion(t, [table(1)], 'copy', { cause: 'both' }).text).toContain('Danach lässt sie sich nicht wiederherstellen.')
    expect(removalQuestion(t, [table(1)], 'copy').text).toBe(`Der Editor kann diese Inhalte nicht behalten. ${copy}`)
  })

  it('speaks of publishing, says once what follows and promises nothing it does not know', () => {
    const { text, warning, confirm } = removalQuestion(t, [{ place: 'Text 1', items: '1 Anker', effect: 'Links entfallen.' }, { place: 'Text 2', items: '1 Bild' }, { place: 'Text 3', items: '1 Anker', effect: 'Links entfallen.' }], null, { publishing: true })
    expect(warning).toEqual(['Beim Veröffentlichen entfällt:', [{ name: 'Text 1', text: ': 1 Anker.' }, { name: 'Text 2', text: ': 1 Bild.' }, { name: 'Text 3', text: ': 1 Anker.' }], 'Links entfallen.'])
    expect(text).toBe('Der Editor kann diese Inhalte nicht behalten.')
    expect(confirm).toBe('Entfernen und veröffentlichen')
  })
})
