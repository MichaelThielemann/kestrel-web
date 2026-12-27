import { describe, expect, it } from 'vitest'
import { isUntranslated, primaryPathOf } from './untranslated'
import type { PageDocument } from '#kestrel-core/app/types/api'

function doc(over: Partial<PageDocument> = {}): PageDocument {
  return {
    id: 'p1',
    createdAt: 0,
    updatedAt: 0,
    slug: 'about',
    title: 'About',
    body: [],
    seo: null,
    status: 'published',
    shareImage: null,
    layout: null,
    _translations: { en: true },
    ...over,
  }
}

describe('isUntranslated', () => {
  it('is false for a page that exists in the language, whatever fields it has there', () => {
    expect(isUntranslated(doc(), 'en')).toBe(false)
    expect(
      isUntranslated(doc({ title: null, body: null, seo: null, _translations: { de: true, en: true } }), 'en'),
    ).toBe(false)
  })

  it('is true for a page that does not exist in the language', () => {
    expect(isUntranslated(doc({ _translations: { de: true, en: false } }), 'en')).toBe(true)
    expect(isUntranslated(doc({ _translations: { de: true } }), 'en')).toBe(true)
  })

  it('is false on a site without languages, whose pages name none', () => {
    expect(isUntranslated(doc({ _translations: undefined }), 'en')).toBe(false)
  })
})

describe('primaryPathOf', () => {
  it('builds the primary-locale path for a normal slug', () => {
    const d = doc({ slug: 'about' })
    expect(primaryPathOf(d, 'de', false, 'home')).toBe('/about')
  })

  it('builds the primary-locale root path for the home slug', () => {
    const d = doc({ slug: 'home' })
    expect(primaryPathOf(d, 'de', false, 'home')).toBe('/')
  })

  it('prefixes the primary locale when prefixPrimary is true', () => {
    const d = doc({ slug: 'about' })
    expect(primaryPathOf(d, 'de', true, 'home')).toBe('/de/about')
  })
})

describe("primaryPathOf with the page's paths", () => {
  it("takes the default locale's path, the parent's slug included", () => {
    expect(primaryPathOf(doc({ slug: 'team', _paths: { de: '/ueber-uns/team', en: null } }), 'de', false, 'home')).toBe(
      '/ueber-uns/team',
    )
  })
})
