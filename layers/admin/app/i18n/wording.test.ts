import { describe, it, expect } from 'vitest'
import { de } from './de'
import { en } from './en'

const entries = (catalog: Record<string, string>) => Object.entries(catalog)

const INFORMAL_PRONOUN = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines|euch|euer|eure)\b/i
const INFORMAL_IMPERATIVE =
  /(^|[.:;—–!?] |\()(Wähle|Gib|Prüfe|Erstelle|Definiere|Markiere|Ziehe?|Verschiebe?|Nimm|Setze?|Lade|Klicke|Öffne|Lösche|Füge|Lege|Trage|Speichere|Beachte|Achte|Versuche|Probiere|Melde|Kopiere|Nutze|Verwende|Zoome?|Bestätige|Suche|Schließe|Starte|Ändere)(?= [a-zäöüß])/
const DEVELOPER_TERMS = /\b(Collections?|Singleton)\b/

describe('german admin wording', () => {
  it('addresses the editor with Sie, never with du', () => {
    const informal = entries(de)
      .filter(([, text]) => INFORMAL_PRONOUN.test(text) || INFORMAL_IMPERATIVE.test(text))
      .map(([key]) => key)
    expect(informal).toEqual([])
  })

  it('words what to do about a failure as a short infinitive, not as an order', () => {
    const orders = entries(de)
      .filter(([key, text]) => /(\.fix|[a-z]Fix\w*)$/.test(key) && /\b[A-Za-zäöü]+n Sie\b/.test(text))
      .map(([key]) => key)
    expect(orders).toEqual([])
  })

  it('names the content groups Sammlung, not Collection, and has no Singleton', () => {
    const developerTerms = entries(de)
      .filter(([, text]) => DEVELOPER_TERMS.test(text))
      .map(([key]) => key)
    expect(developerTerms).toEqual([])
  })

  it('calls the single-entry mode Single entry in English', () => {
    expect(en['dash.mode.singleton']).toBe('Single entry')
  })

  const withoutPlaceholders = (text: string) => text.replace(/\{[^}]*\}/g, '')

  it('calls a content item Eintrag and an address Adresse, never Datensatz, Dokument, Slug or Posts', () => {
    const offenders = entries(de)
      .filter(([, text]) => /\b(Datensatz|Datensätze\w*|Dokumente?\w*|Slug|Posts?)\b/.test(withoutPlaceholders(text)))
      .map(([key]) => key)
    expect(offenders).toEqual([])
  })

  it('calls a content item entry and an address address in English, never record, document or slug', () => {
    const offenders = entries(en)
      .filter(([, text]) => /\b(records?|documents?|slug|posts?)\b/i.test(withoutPlaceholders(text)))
      .map(([key]) => key)
    expect(offenders).toEqual([])
  })

  const CONFIRM_BODY = /\.(confirm[A-Z]\w*|\w*Confirm(In)?)(_(one|other))?$/
  const ASKS_UNDER_A_PLAIN_TITLE = ['replication.confirmRestore', 'session.idle.discardConfirm']

  it.each([
    ['German', de],
    ['English', en],
  ])('leaves the asking to the title of a dialog in %s and states the consequence below it', (_language, catalog) => {
    const asking = entries(catalog)
      .filter(([key, text]) => CONFIRM_BODY.test(key) && !key.includes('Title') && text.includes('?'))
      .map(([key]) => key)
    expect(asking.filter((key) => !ASKS_UNDER_A_PLAIN_TITLE.includes(key))).toEqual([])
  })
})

describe('admin punctuation', () => {
  const OTHERS = /[\p{L}}] ?…/u

  it('sets an ellipsis after a German word with a no-break space', () => {
    expect(
      entries(de)
        .filter(([, text]) => OTHERS.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })

  it('sets an ellipsis after an English word without a space', () => {
    expect(
      entries(en)
        .filter(([, text]) => /[\p{L}}][ \u00a0]…/u.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })

  it('writes "z. B." with a no-break space', () => {
    expect(
      entries(de)
        .filter(([, text]) => /\bz\. ?B\./.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })
})

describe('date field messages', () => {
  it('name no button, since the field stands beside different ones', () => {
    expect(
      [de['datePicker.dateMissing'], de['datePicker.timeMissing']].filter((text) => /speichern/.test(text)),
    ).toEqual([])
    expect(
      [en['datePicker.dateMissing'], en['datePicker.timeMissing']].filter((text) => /\bsave\b/.test(text)),
    ).toEqual([])
  })
})
