import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { languageRefusal } from './language-refusal'

const refused = (reason: string, locale: string | undefined, more: Record<string, unknown> = {}) =>
  boundaryCast<ApiErrorDetails>(
    {
      fields: [{ field: 'slug', message: 'server text', reason, ...(locale === undefined ? {} : { locale }) }],
      ...more,
    },
    'json',
  )
const gapsIn = (...locales: string[]) => ({
  reason: 'incomplete',
  gaps: locales.map((locale) => ({ locale, paths: ['/title'], total: 1 })),
})

describe('languageRefusal', () => {
  const said = (details: ApiErrorDetails) => languageRefusal(catalogTranslate('de'), details)

  it('names the language and what to do for each reason', () => {
    expect(said(refused('ownSlugMissing', 'de'))).toEqual({
      message: 'In DE fehlt die Adresse.',
      fix: 'Die Adresse in DE eintragen.',
    })
    expect(said(refused('translationIncomplete', 'en', { reason: 'translationFieldsEmpty' }))).toEqual({
      message: 'In EN sind übersetzte Felder leer.',
      fix: 'Die leeren Felder in EN ausfüllen.',
    })
    expect(said(refused('translationIncomplete', 'en', { reason: 'translationIncomplete' }))?.message).toBe(
      'EN ist unter der gemeinsamen Adresse online und braucht seine übersetzten Texte.',
    )
    expect(said(refused('translationIncomplete', 'en'))?.message).toBe(
      'EN ist unter der gemeinsamen Adresse online und braucht seine übersetzten Texte.',
    )
  })

  it('names every language with empty required fields, each once', () => {
    expect(said(refused('translationIncomplete', 'en', gapsIn('en')))).toEqual({
      message: 'In EN wären online Pflichtfelder leer.',
      fix: 'Die leeren Pflichtfelder in EN ausfüllen.',
    })
    expect(said(refused('translationIncomplete', 'en', gapsIn('en', 'fr')))).toEqual({
      message: 'In EN, FR wären online Pflichtfelder leer.',
      fix: 'Die leeren Pflichtfelder in EN, FR ausfüllen.',
    })
    expect(languageRefusal(catalogTranslate('en'), refused('translationIncomplete', 'en', gapsIn('en', 'fr')))).toEqual(
      {
        message: 'Required fields would be empty online in EN, FR.',
        fix: 'Fill in the empty required fields in EN, FR.',
      },
    )
  })

  it('speaks of a language without its name where the answer names none', () => {
    expect(said(refused('ownSlugMissing', undefined))).toEqual({
      message: 'Der Eintrag hat in der zu veröffentlichenden Sprache keine Adresse.',
      fix: 'Die Adresse eintragen.',
    })
  })

  it('has nothing to say about any other refusal', () => {
    expect(said(refused('taken', 'en'))).toBeUndefined()
    expect(languageRefusal(catalogTranslate('de'), undefined)).toBeUndefined()
  })
})
