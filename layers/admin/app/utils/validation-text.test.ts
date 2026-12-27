import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { causeAndFix, fieldText, pluralRule, validationParts, validationText } from './validation-text'
import { besides } from './row-errors'

describe('pluralRule', () => {
  it('tells one from every other count', () => {
    expect([0, 1, 2, 5].map((count) => pluralRule('en', count))).toEqual(['other', 'one', 'other', 'other'])
    expect([0, 1, 2].map((count) => pluralRule('de', count))).toEqual(['other', 'one', 'other'])
  })

  it('falls back to the English rule for a tag the runtime rejects', () => {
    expect(pluralRule('not a language tag', 1)).toBe('one')
    expect(pluralRule('not a language tag', 2)).toBe('other')
  })
})

describe('validationText', () => {
  it('writes the numbers of a problem in the format of the language', () => {
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.min', params: { min: 1.5 } })).toBe(
      'Muss mindestens 1,5 sein.',
    )
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.maxLength', params: { max: 10000 } })).toBe(
      'Darf höchstens 10.000 Zeichen lang sein.',
    )
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxLength', params: { max: 10000 } })).toBe(
      'Must be at most 10,000 characters.',
    )
  })

  it('takes a number as it is when the language tag is not valid', () => {
    expect(
      validationText(catalogTranslate('en'), 'not a language tag', { key: 'validation.min', params: { min: 3 } }),
    ).toBe('Must be at least 3.')
  })

  it('takes the plural form of an item count', () => {
    expect(
      validationText(catalogTranslate('de'), 'de', { key: 'validation.underItems', params: { count: 1, min: 3 } }),
    ).toBe('Diese Liste hat 1 Zeile, nötig sind mindestens 3.\nLösung: Weitere Zeilen hinzufügen.')
    expect(
      validationText(catalogTranslate('de'), 'de', { key: 'validation.underItems', params: { count: 2, min: 3 } }),
    ).toBe('Diese Liste hat 2 Zeilen, nötig sind mindestens 3.\nLösung: Weitere Zeilen hinzufügen.')
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxEntries', params: { count: 1 } })).toBe(
      'At most 1 is allowed.',
    )
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxEntries', params: { count: 4 } })).toBe(
      'At most 4 are allowed.',
    )
  })

  it('says on a line of its own what to do about a refused link address, and takes the two apart again', () => {
    const t = catalogTranslate('de')
    const cause = 'Diese Adresse ist nicht erlaubt.'
    const fix = 'Eine http(s)-, mailto- oder tel-Adresse oder einen Pfad verwenden, der mit /, # oder ? beginnt.'
    const text = validationText(t, 'de', { key: 'validation.linkAddress' })
    expect(text).toBe(`${cause}\nLösung: ${fix}`)
    expect(validationParts(t, text)).toEqual({ cause, fix })
    expect(validationParts(t, besides(text, 'Ungültiges Format.'))).toEqual({
      cause: `${cause} Ungültiges Format.`,
      fix,
    })
    expect(validationParts(t, 'Ungültiges Format.')).toEqual({ cause: 'Ungültiges Format.' })
  })

  it('says how to correct a value that is not one of the options', () => {
    const t = catalogTranslate('de')
    expect(validationParts(t, validationText(t, 'de', { key: 'validation.invalidSelection' }))).toEqual({
      cause: 'Der gewählte Wert gehört nicht zur Auswahl.',
      fix: 'Eine der Optionen wählen.',
    })
    expect(validationParts(t, validationText(t, 'de', { key: 'validation.invalidSelections' }))).toEqual({
      cause: 'Mindestens ein gewählter Wert gehört nicht zur Auswahl.',
      fix: 'Jeden Wert mit Warndreieck („Nicht mehr verfügbar“) entfernen.',
    })
  })

  it('needs no params for a problem without any', () => {
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.required' })).toBe(
      'Dieses Feld ist erforderlich.',
    )
  })
})

describe('a text at a field with its way out', () => {
  const t = catalogTranslate('de')
  const text = causeAndFix(t, 'Die Datei fehlt.', 'Eine andere wählen.')

  it('keeps the way out on a line of its own and gives both apart', () => {
    expect(text).toBe('Die Datei fehlt.\nLösung: Eine andere wählen.')
    expect(validationParts(t, text)).toEqual({ cause: 'Die Datei fehlt.', fix: 'Eine andere wählen.' })
    expect(fieldText(t, text)).toEqual({ message: 'Die Datei fehlt.', fix: 'Eine andere wählen.' })
  })

  it('stays as it is without one', () => {
    expect(validationParts(t, 'Zu lang.')).toEqual({ cause: 'Zu lang.' })
    expect(fieldText(t, 'Zu lang.')).toBe('Zu lang.')
    expect(fieldText(t, { message: 'Vergeben.', fix: 'Ändern.' })).toEqual({ message: 'Vergeben.', fix: 'Ändern.' })
    expect(fieldText(t, null)).toBeNull()
  })

  it('names the causes before the ways out where two problems stand at one place, each once', () => {
    const both = besides(text, causeAndFix(t, 'Der Eintrag fehlt.', 'Einen anderen wählen.'))
    expect(both).toBe('Die Datei fehlt. Der Eintrag fehlt.\nLösung: Eine andere wählen.\nLösung: Einen anderen wählen.')
    expect(validationParts(t, both)).toEqual({
      cause: 'Die Datei fehlt. Der Eintrag fehlt.',
      fix: 'Eine andere wählen. Einen anderen wählen.',
    })
    expect(besides(besides(text, 'Zu lang.'), text)).toBe('Die Datei fehlt. Zu lang.\nLösung: Eine andere wählen.')
  })
})
