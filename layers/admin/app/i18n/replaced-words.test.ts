import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

const catalogs = {
  de: {
    messages: de,
    words: [
      /Inhaltsbl[oö]ck/,
      /Block(struktur|typ|feld|alias|inhalt)/i,
      /Baustein/,
      /\bVerlauf\b/,
      /Umrechnen/,
      /Serverprotokoll|Server-Log/,
      /\b[Ee]rstellen Sie\b/,
      /\} erstellen|Übersetzung erstellen/,
      /Versionsverl[aä]uf/,
      /Versionsgeschichte/,
      /ins Leere/,
      /fehlerhafte[nr]? Links?/i,
      /kaputt/i,
      /\bweg\b/,
      /geklappt/,
      /\bRestore\b/,
      /Wiederherstellung vorgemerkt/,
      /Festplatte|\bPlatten?\b/,
      /nächsten Bereinigung/,
      /Bearbeitungsstand/,
      /Medienbibliothek/,
      /Zuschnitt/,
      /Abmessung/,
      /\b[Gg]enerieren\b/,
      /\bKeys?\b/,
      /Weitere Aktionen/,
      /Weitere anzeigen/,
      /Mehr laden/,
      /Erneut laden/,
      /^Aktualisieren$/,
      /Ereignis/,
      /Neuer (Benutzer|Ordner)/,
    ],
  },
  en: {
    messages: en,
    words: [
      /content blocks?\b/i,
      /version history/i,
      /lead nowhere|point at nothing/i,
      /editing status/i,
      /^Try again$/,
      /^(Content )?Locale$/i,
      /fullscreen/i,
      /^Load more$/,
      /^Refresh$/,
    ],
  },
}

describe('replaced words', () => {
  for (const [lang, { messages, words }] of Object.entries(catalogs)) {
    for (const word of words) {
      it(`${lang}: no text contains ${word.source}`, () => {
        expect(
          Object.entries(messages)
            .filter(([, text]) => word.test(text))
            .map(([key, text]) => `${key}: ${text}`),
        ).toEqual([])
      })
    }
  }

  it('en: image variants are generated, never rendered', () => {
    expect(
      Object.entries(en)
        .filter(
          ([key, text]) => /^(images|mediaCrop|mediaReplace)\./.test(key) && /\b(re-?)?render(ed|ing|s)?\b/i.test(text),
        )
        .map(([key, text]) => `${key}: ${text}`),
    ).toEqual([])
  })
})
