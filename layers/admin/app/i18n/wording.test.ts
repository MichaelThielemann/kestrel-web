import { describe, it, expect } from 'vitest'
import { de } from './de'
import { en } from './en'

const entries = (catalog: Record<string, string>) => Object.entries(catalog)

const INFORMAL_PRONOUN = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines|euch|euer|eure)\b/i
const INFORMAL_IMPERATIVE = /(^|[.:;—–!?] |\()(Wähle|Gib|Prüfe|Erstelle|Definiere|Markiere|Ziehe?|Verschiebe?|Nimm|Setze?|Lade|Klicke|Öffne|Lösche|Füge|Lege|Trage|Speichere|Beachte|Achte|Versuche|Probiere|Melde|Kopiere|Nutze|Verwende|Zoome?|Bestätige|Suche|Schließe|Starte|Ändere)(?= [a-zäöüß])/
const DEVELOPER_TERMS = /\b(Collections?|Singleton)\b/

describe('german admin wording', () => {
  it('addresses the editor with Sie, never with du', () => {
    const informal = entries(de).filter(([, text]) => INFORMAL_PRONOUN.test(text) || INFORMAL_IMPERATIVE.test(text)).map(([key]) => key)
    expect(informal).toEqual([])
  })

  it('names the content groups Sammlung, not Collection, and has no Singleton', () => {
    const developerTerms = entries(de).filter(([, text]) => DEVELOPER_TERMS.test(text)).map(([key]) => key)
    expect(developerTerms).toEqual([])
  })

  it('calls the single-entry mode Single entry in English', () => {
    expect(en['dash.mode.singleton']).toBe('Single entry')
  })
})
