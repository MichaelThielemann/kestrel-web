import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../../i18n/__fixtures__/catalog-translate'
import { partsOf } from '../display-text'
import { removalQuestion, type Removal } from '../questions'
import type { RichtextLoss } from '../richtext-loss'
import { NO_LOSS } from './gone-content'
import { removedItems, storedNote, type StoredTextState } from './stored-note'

const t = catalogTranslate('de')
type Given = Omit<Partial<RichtextLoss>, 'pictures'> & { pictures?: string[] }
const loss = ({ pictures = [], ...more }: Given): RichtextLoss => ({ ...NO_LOSS, ...more, pictures: pictures.map((alt) => ({ alt })) })
const said = (more: Given, state: StoredTextState) => {
  const { title, text } = storedNote(t, loss(more), state)
  const parts = partsOf(text)
  return [title, ...(parts.blocks ?? [parts]).flatMap(({ message, fix }) => [message.replaceAll('\u00a0', ' '), ...(fix === undefined ? [] : [`fix: ${fix}`])])]
}

describe('storedNote', () => {
  it('says what goes when the text is changed, how much of it and what stays', () => {
    expect(said({ pictures: ['Hafen'], tables: 1 }, 'stored')).toEqual([
      'Nur Text möglich',
      'Wenn Sie diesen Text ändern und speichern, entfällt: 1 Bild („Hafen“), 1 Tabelle.',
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
    expect(said({ formats: ['richtext.bold'] }, 'edited')[1]).toBe('Beim Speichern entfällt folgende Formatierung: Fett. Die Wörter bleiben erhalten.')
    expect(said({ formats: ['richtext.bold'] }, 'reworded')[1]).toBe('Beim Speichern entfällt folgende Formatierung: Fett.')
  })

  it('names what is not shown to someone who may not change the text, and no save', () => {
    expect(said({ pictures: [''], tables: 1, formats: ['richtext.bold'], links: ['Preise'], anchors: 1 }, 'viewed')).toEqual([
      'Hier nicht zu sehen',
      'Gespeichert: 1 Bild ohne Alternativtext, 1 Tabelle, Formatierung (Fett), 1 Link („Preise“), 1 Anker.',
      'Die Wörter der Tabelle stehen hier, eine Zeile je Absatz.',
    ])
    expect(said({ alignment: true }, 'viewed')).toEqual(['Hinweis zur Formatierung', expect.stringContaining('Ausrichtungen')])
  })

  it('names an anchor on its own and what follows from it', () => {
    expect(said({ anchors: 1 }, 'edited')).toEqual(['Hinweis zu den Ankern', 'Beim Speichern entfällt: 1 Anker. Links dorthin springen nicht mehr.', 'fix: Die Änderung an diesem Text rückgängig machen.'])
    expect(said({ anchors: 2, formats: ['richtext.loss.format.look'] }, 'stored')).toEqual(['Hinweis zur Formatierung', 'Wenn Sie diesen Text ändern und speichern, entfällt: Formatierung (Gestaltung), 2 Anker. Links dorthin springen nicht mehr.'])
  })

  it('keeps the words about formats, alignment and links', () => {
    expect(said({ formats: ['richtext.heading3', 'richtext.loss.format.small', 'richtext.heading3'] }, 'stored')).toEqual(['Hinweis zur Formatierung', 'Wenn Sie diesen Text ändern und speichern, entfällt folgende Formatierung: Überschrift 3, Kleine Schrift. Die Wörter bleiben erhalten.'])
    expect(said({ alignment: true }, 'edited')[0]).toBe('Hinweis zur Formatierung')
    expect(said({ links: ['Preise'] }, 'stored')).toEqual(['Hinweis zu den Links', 'Dieser Link hat eine Adresse, die nicht gespeichert werden kann: „Preise“. Wenn Sie diesen Text ändern und speichern, entfällt der Link. Die Wörter bleiben erhalten.'])
    expect(said({ links: ['Preise', 'Plan'] }, 'edited')).toEqual(['Hinweis zu den Links', 'Diese Links haben Adressen, die nicht gespeichert werden können: „Preise“, „Plan“. Beim Speichern entfallen die Links. Die Wörter bleiben erhalten.'])
    expect(said({ links: ['Preise'] }, 'reworded')).toEqual(['Hinweis zu den Links', 'Dieser Link hat eine Adresse, die nicht gespeichert werden kann: „Preise“. Beim Speichern entfällt der Link.'])
  })
})

describe('removedItems', () => {
  it.each<[Given, string]>([
    [{ pictures: ['Hafen', '', ''] }, '3 Bilder („Hafen“, 2 ohne Alternativtext)'],
    [{ pictures: ['', ''] }, '2 Bilder ohne Alternativtext'],
    [{ pictures: ['a', 'b', 'c', 'd', 'e', 'f'] }, '6 Bilder („a“, „b“, „c“, „d“, „e“, …)'],
    [{ pictures: ['Ein sehr langer Alternativtext, der alles beschreibt'] }, '1 Bild („Ein sehr langer Alternativtext, der alle…“)'],
    [{ tables: 1, formats: ['richtext.bold', 'richtext.italic', 'richtext.bold'], links: ['Preise', ''], anchors: 1 }, '1 Tabelle, Formatierung (Fett, Kursiv), 2 Links („Preise“), 1 Anker'],
    [{ links: [''] }, '1 Link'],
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

  it('names every place in a list, below what happens', () => {
    const { title, text, warning, confirm, keep, harmless } = removalQuestion(t, Array.from({ length: 7 }, (_, i) => table(i + 1)), 'versions')
    expect([title, confirm, keep, harmless]).toEqual(['Gespeicherte Inhalte entfernen?', 'Entfernen und speichern', 'Weiter bearbeiten', undefined])
    expect(text).toBe('Die bisherige Fassung steht unter „Versionen“ und lässt sich von dort wiederherstellen.')
    expect(warning).toEqual(['Beim Speichern entfällt:', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `Text ${n}`, text: ': 1 Tabelle.' })), 'Dabei entfallen keine Wörter.'])
  })

  it('says that no words go only where that is true of every place', () => {
    const { warning, text } = removalQuestion(t, [table(1), { place: 'Text 2', items: '1 Bild' }], 'lost')
    expect(warning).toEqual(['Beim Speichern entfällt:', [{ name: 'Text 1', text: ': 1 Tabelle.' }, { name: 'Text 2', text: ': 1 Bild.' }]])
    expect(text).toBe('Sie können die bisherige Fassung danach nicht wiederherstellen.')
  })

  it('speaks of publishing, says once what follows and promises nothing it does not know', () => {
    const { text, warning, confirm } = removalQuestion(t, [{ place: 'Text 1', items: '1 Anker', effect: 'Links entfallen.' }, { place: 'Text 2', items: '1 Bild' }, { place: 'Text 3', items: '1 Anker', effect: 'Links entfallen.' }], null, true)
    expect(text).toBeUndefined()
    expect(warning).toEqual(['Beim Veröffentlichen entfällt:', [{ name: 'Text 1', text: ': 1 Anker.' }, { name: 'Text 2', text: ': 1 Bild.' }, { name: 'Text 3', text: ': 1 Anker.' }], 'Links entfallen.'])
    expect(confirm).toBe('Entfernen und veröffentlichen')
  })
})
