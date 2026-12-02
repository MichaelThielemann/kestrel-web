import { describe, expect, it } from 'vitest'
import { SITE_TEXT_KEYS } from '#kestrel-core/app/utils/site-i18n'
import { BUILT_IN_SITE_TEXTS, fillSiteText, resolveSiteText, siteTextLang } from './site-texts'

describe('the built-in frame texts', () => {
  it('give every key a text in both shipped languages', () => {
    for (const lang of ['de', 'en']) {
      expect(Object.keys(BUILT_IN_SITE_TEXTS[lang] ?? {}).sort(), lang).toEqual([...SITE_TEXT_KEYS].sort())
    }
  })
})

describe('resolveSiteText', () => {
  const overrides = { fr: { skipLink: 'Aller au contenu', home: 'Accueil' }, de: { home: 'Start' } }

  it('takes the override of the page language first', () => {
    expect(resolveSiteText('skipLink', 'fr', 'de', overrides)).toEqual({ text: 'Aller au contenu', lang: 'fr' })
  })

  it('takes the built-in text of the page language when it has no override', () => {
    expect(resolveSiteText('skipLink', 'de', 'en', overrides)).toEqual({ text: 'Zum Inhalt springen', lang: 'de' })
    expect(resolveSiteText('notFound', 'en', 'de', overrides)).toEqual({ text: 'Page not found', lang: 'en' })
  })

  it('prefers an override over the built-in text of the same language', () => {
    expect(resolveSiteText('home', 'de', 'de', overrides)).toEqual({ text: 'Start', lang: 'de' })
  })

  it('falls back text by text: a key the page language lacks comes from the default language, then from English', () => {
    expect(resolveSiteText('notFound', 'fr', 'de', overrides)).toEqual({ text: 'Seite nicht gefunden', lang: 'de' })
    expect(resolveSiteText('notFound', 'fr', 'nl', overrides)).toEqual({ text: 'Page not found', lang: 'en' })
    expect(resolveSiteText('notFound', 'nl', 'fr', overrides)).toEqual({ text: 'Page not found', lang: 'en' })
  })

  it('reads a regional tag as its base language and keeps the tag of an override', () => {
    expect(resolveSiteText('skipLink', 'fr-CH', 'de', overrides)).toEqual({ text: 'Aller au contenu', lang: 'fr' })
    expect(resolveSiteText('skipLink', 'de-AT', 'en', {})).toEqual({ text: 'Zum Inhalt springen', lang: 'de' })
  })

  it('never reads an inherited object member as a language or a text', () => {
    expect(resolveSiteText('skipLink', 'constructor', 'toString', {})).toEqual({ text: 'Skip to content', lang: 'en' })
  })
})

describe('siteTextLang', () => {
  it('names a language only when the text is not in the page language', () => {
    expect(siteTextLang({ text: 'x', lang: 'en' }, 'fr')).toBe('en')
    expect(siteTextLang({ text: 'x', lang: 'fr' }, 'fr')).toBeUndefined()
    expect(siteTextLang({ text: 'x', lang: 'de' }, 'DE')).toBeUndefined()
  })
})

describe('fillSiteText', () => {
  it('replaces named placeholders and leaves unknown ones', () => {
    expect(fillSiteText('Block "{type}" {other}', { type: 'hero' })).toBe('Block "hero" {other}')
  })
})
