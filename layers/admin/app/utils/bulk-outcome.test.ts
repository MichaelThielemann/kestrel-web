import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { interpolate } from '../i18n/translate'
import { doneText, outcomeText, outcomeTitle, partlyDone, shortLabel, type BulkVerb } from './bulk-outcome'

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate((de as Record<string, string>)[key] ?? key, params)

describe('the outcome of an action on several entries', () => {
  it.each<[BulkVerb, string, string, string]>([
    [
      { kind: 'publish' },
      'Veröffentlichen: 3 von 25 mit Fehlern',
      '22 veröffentlicht, 3 mit Fehlern',
      '25 veröffentlicht',
    ],
    [
      { kind: 'unpublish' },
      'Zurückziehen: 3 von 25 mit Fehlern',
      '22 zurückgezogen, 3 mit Fehlern',
      '25 zurückgezogen',
    ],
    [
      { kind: 'trash' },
      'Löschen: 3 von 25 mit Fehlern',
      '22 in den Papierkorb verschoben, 3 mit Fehlern',
      '25 in den Papierkorb verschoben',
    ],
    [{ kind: 'delete' }, 'Löschen: 3 von 25 mit Fehlern', '22 gelöscht, 3 mit Fehlern', '25 gelöscht'],
    [
      { kind: 'step', label: 'Freigeben' },
      'Freigeben: 3 von 25 mit Fehlern',
      'Freigeben: 22 ausgeführt, 3 mit Fehlern',
      'Freigeben: 25 ausgeführt',
    ],
    [
      { kind: 'trash', from: 'Seiten' },
      'Löschen: 3 von 25 mit Fehlern',
      '22 Einträge aus „Seiten“ in den Papierkorb verschoben, 3 mit Fehlern',
      '25 Einträge aus „Seiten“ in den Papierkorb verschoben',
    ],
    [
      { kind: 'restore', to: 'Seiten' },
      'Wiederherstellen: 3 von 25 mit Fehlern',
      '22 Einträge in „Seiten“ wiederhergestellt, 3 mit Fehlern',
      '25 Einträge in „Seiten“ wiederhergestellt',
    ],
    [
      { kind: 'move', folder: 'reisen/2026' },
      'Dateien nach „reisen/2026“ verschieben: 3 von 25 mit Fehlern',
      '22 Dateien nach „reisen/2026“ verschoben, 3 mit Fehlern',
      '25 Dateien nach „reisen/2026“ verschoben',
    ],
    [
      { kind: 'move', folder: '' },
      'Dateien nach „Alle Medien“ verschieben: 3 von 25 mit Fehlern',
      '22 Dateien nach „Alle Medien“ verschoben, 3 mit Fehlern',
      '25 Dateien nach „Alle Medien“ verschoben',
    ],
    [
      { kind: 'purge' },
      'Dateien endgültig löschen: 3 von 25 mit Fehlern',
      '22 Dateien endgültig gelöscht, 3 mit Fehlern',
      '25 Dateien endgültig gelöscht',
    ],
  ])('is worded for %o', (verb, title, text, done) => {
    expect(outcomeTitle(t, verb, { failed: 3, total: 25 })).toBe(title)
    expect(outcomeText(t, verb, { done: 22, failed: 3 })).toBe(text)
    expect(doneText(t, verb, 25)).toBe(done)
  })

  it('counts a single file as one', () => {
    expect(outcomeText(t, { kind: 'move', folder: 'reisen' }, { done: 1, failed: 24 })).toBe(
      '1 Datei nach „reisen“ verschoben, 24 mit Fehlern',
    )
    expect(outcomeText(t, { kind: 'purge' }, { done: 1, failed: 24 })).toBe(
      '1 Datei endgültig gelöscht, 24 mit Fehlern',
    )
    expect(doneText(t, { kind: 'move', folder: 'reisen' }, 1)).toBe('1 Datei nach „reisen“ verschoben')
    expect(doneText(t, { kind: 'purge' }, 1)).toBe('1 Datei endgültig gelöscht')
  })

  it('counts a single entry as one', () => {
    expect(doneText(t, { kind: 'trash', from: 'Seiten' }, 1)).toBe(
      '1 Eintrag aus „Seiten“ in den Papierkorb verschoben',
    )
    expect(outcomeText(t, { kind: 'trash', from: 'Seiten' }, { done: 1, failed: 24 })).toBe(
      '1 Eintrag aus „Seiten“ in den Papierkorb verschoben, 24 mit Fehlern',
    )
    expect(doneText(t, { kind: 'restore', to: 'Seiten' }, 1)).toBe('1 Eintrag in „Seiten“ wiederhergestellt')
    expect(outcomeText(t, { kind: 'restore', to: 'Seiten' }, { done: 1, failed: 24 })).toBe(
      '1 Eintrag in „Seiten“ wiederhergestellt, 24 mit Fehlern',
    )
  })

  it('has a short name without the folder for a text that quotes it', () => {
    expect(shortLabel(t, { kind: 'move', folder: 'reisen' })).toBe('Dateien verschieben')
    expect(shortLabel(t, { kind: 'trash' })).toBe('Löschen')
  })

  it('counts no entries that went through where none did', () => {
    expect(outcomeText(t, { kind: 'trash' }, { done: 0, failed: 21 })).toBe('Löschen: 21 von 21 mit Fehlern')
    expect(outcomeText(t, { kind: 'step', label: 'Freigeben' }, { done: 0, failed: 2 })).toBe(
      'Freigeben: 2 von 2 mit Fehlern',
    )
  })

  it('says how far a run got that ended before every entry', () => {
    expect(partlyDone(t, { done: 120, failed: 0, open: 80 })).toBe('120 erledigt, 80 nicht ausgeführt')
    expect(partlyDone(t, { done: 120, failed: 3, open: 77 })).toBe('120 erledigt, 3 mit Fehlern, 77 nicht ausgeführt')
  })
})
