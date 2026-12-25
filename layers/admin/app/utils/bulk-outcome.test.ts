import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { interpolate } from '../i18n/translate'
import { doneText, outcomeText, outcomeTitle, partlyDone, type BulkVerb } from './bulk-outcome'

const t = (key: string, params?: Record<string, unknown>) => interpolate((de as Record<string, string>)[key] ?? key, params)

describe('the outcome of an action on several entries', () => {
  it.each<[BulkVerb, string, string, string]>([
    [{ kind: 'publish' }, 'Veröffentlichen: 3 von 25 fehlgeschlagen', '22 veröffentlicht, 3 fehlgeschlagen', '25 veröffentlicht'],
    [{ kind: 'unpublish' }, 'Zurückziehen: 3 von 25 fehlgeschlagen', '22 zurückgezogen, 3 fehlgeschlagen', '25 zurückgezogen'],
    [{ kind: 'trash' }, 'Löschen: 3 von 25 fehlgeschlagen', '22 in den Papierkorb verschoben, 3 fehlgeschlagen', '25 in den Papierkorb verschoben'],
    [{ kind: 'delete' }, 'Löschen: 3 von 25 fehlgeschlagen', '22 gelöscht, 3 fehlgeschlagen', '25 gelöscht'],
    [{ kind: 'step', label: 'Freigeben' }, 'Freigeben: 3 von 25 fehlgeschlagen', 'Freigeben: 22 ausgeführt, 3 fehlgeschlagen', 'Freigeben: 25 ausgeführt'],
  ])('is worded for %o', (verb, title, text, done) => {
    expect(outcomeTitle(t, verb, { failed: 3, total: 25 })).toBe(title)
    expect(outcomeText(t, verb, { done: 22, failed: 3 })).toBe(text)
    expect(doneText(t, verb, 25)).toBe(done)
  })

  it('counts no entries that went through where none did', () => {
    expect(outcomeText(t, { kind: 'trash' }, { done: 0, failed: 21 })).toBe('Löschen: 21 von 21 fehlgeschlagen')
    expect(outcomeText(t, { kind: 'step', label: 'Freigeben' }, { done: 0, failed: 2 })).toBe('Freigeben: 2 von 2 fehlgeschlagen')
  })

  it('says how far a run got that ended before every entry', () => {
    expect(partlyDone(t, { done: 120, failed: 0, open: 80 })).toBe('120 erledigt, 80 nicht ausgeführt')
    expect(partlyDone(t, { done: 120, failed: 3, open: 77 })).toBe('120 erledigt, 3 fehlgeschlagen, 77 nicht ausgeführt')
  })
})
