import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { pluralRule, validationText } from './validation-text'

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
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.min', params: { min: 1.5 } })).toBe('Muss mindestens 1,5 sein.')
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.maxLength', params: { max: 10000 } })).toBe('Darf höchstens 10.000 Zeichen lang sein.')
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxLength', params: { max: 10000 } })).toBe('Must be at most 10,000 characters.')
  })

  it('takes a number as it is when the language tag is not valid', () => {
    expect(validationText(catalogTranslate('en'), 'not a language tag', { key: 'validation.min', params: { min: 3 } })).toBe('Must be at least 3.')
  })

  it('takes the plural form of an item count', () => {
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.minItems', params: { count: 1 } })).toBe('Mindestens 1 Eintrag hinzufügen.')
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.minItems', params: { count: 2 } })).toBe('Mindestens 2 Einträge hinzufügen.')
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxItems', params: { count: 1 } })).toBe('Use at most 1 item.')
    expect(validationText(catalogTranslate('en'), 'en', { key: 'validation.maxItems', params: { count: 4 } })).toBe('Use at most 4 items.')
  })

  it('needs no params for a problem without any', () => {
    expect(validationText(catalogTranslate('de'), 'de', { key: 'validation.required' })).toBe('Dieses Feld ist erforderlich.')
  })
})
