import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

const texts = (catalog: Record<string, string>, name: string) =>
  `${catalog[`outcome.${name}`]} ${catalog[`outcome.${name}.fix`]}`

describe('the words of a write without an answer', () => {
  it.each([
    ['sessionEnd', /Sitzung/, /Anmeldung/, /session/, /sign-in/],
    ['eventAbandon', /aufgegeben.*aufgeben/, /verw[eo]rf/, /given up.*give it up/, /discard/],
    ['revisionRestore', /Version.*wiederhergestellt/, /Stand/, /version/, /state/],
    ['revisionLabel', /Version/, /Stand/, /version/, /state/],
    ['unpublish', /zurückgezogen.*zurückziehen/, /zurücknehmen|zurückgenommen/, /unpublish/, /taken back/],
    ['pathsRebuild', /neu berechnet.*neu berechnen/, /aufgebaut|aufbauen/, /rebuil/, /recalculat/],
    ['refsRebuild', /neu geprüft/, /aufgebaut|aufbauen/, /checked/, /rebuil/],
    ['linksRebuild', /neu geprüft/, /aufgebaut|aufbauen/, /checked/, /rebuil/],
    ['publishAll', /neu gerendert.*neu rendern/, /eröffentlich/, /re-render/, /publish/],
    ['renderRetry', /neu gerendert.*neu rendern/, /gestartet/, /re-render/, /start/],
    ['filesExport', /Medien/, /Dateien/, /media/, /files/],
    ['publicRepair', /öffentlichen Medienkopien/, /Dateien/, /public media copies/, /files/],
    ['snapshot', /Snapshot/, /Sicherung/, /snapshot/i, /backup/],
    ['migrations', /angewendet.*anwenden/, /ausgeführt|ausführen/, /applied.*[Aa]pply/, /run them/],
    ['imagesSync', /synchronisiert.*synchronisieren/, /gestartet/, /synchroni[sz]ed.*synchroni[sz]e/, /started/],
    ['mediaStrip', /Metadaten/, /Bereinig|bereinig/, /metadata/i, /clean/],
    ['inbox', /Benachrichtigungen/, /Nachrichten geändert/, /notifications/, /messages/],
  ])('%s says what its button says', (name, german, notGerman, english, notEnglish) => {
    expect(texts(de, name)).toMatch(german)
    expect(texts(de, name)).not.toMatch(notGerman)
    expect(texts(en, name)).toMatch(english)
    expect(texts(en, name)).not.toMatch(notEnglish)
  })

  it('never asks to do something "erneut neu"', () => {
    expect(Object.entries(de).filter(([key, value]) => key.startsWith('outcome.') && /erneut neu/.test(value))).toEqual(
      [],
    )
  })

  it('sends a person who may not be signed out to where they can sign out', () => {
    expect(de['outcome.signOut.fix']).toBe(
      'Den Adminbereich öffnen. Erscheint er ohne Anmeldung, dort abmelden. Auf einem fremden Gerät zusätzlich das Browserfenster schließen.',
    )
    expect(en['outcome.signOut.fix']).toBe(
      'Open the admin. If it appears without signing in, sign out there. On a device that is not yours, also close the browser window.',
    )
  })

  it.each([
    ['de', de],
    ['en', en],
  ])('points to the prepared restore under replication (%s)', (_lang, catalog) => {
    expect(catalog['outcome.backupRestore.fix']).toContain(catalog['system.tabs.replication'])
    expect(catalog['outcome.backupRestore.fix']).toContain(catalog['replication.restoreDoneTitle'])
  })
})
