import { describe, expect, it } from 'vitest'
import { previewBannerOf, untranslatedPagesOf } from './site-model-defaults'

describe('shared/model exports the public layer falls back on', () => {
  it('answers 404 for an untranslated page and shows the preview banner when the project exports neither', () => {
    expect(untranslatedPagesOf({ defaultLocale: 'en' })).toBe('notFound')
    expect(previewBannerOf({ defaultLocale: 'en' })).toBe(true)
  })

  it('keeps the values a project exports', () => {
    expect(untranslatedPagesOf({ untranslatedPages: 'redirect' })).toBe('redirect')
    expect(untranslatedPagesOf({ untranslatedPages: 'notFound' })).toBe('notFound')
    expect(previewBannerOf({ previewBanner: false })).toBe(false)
    expect(previewBannerOf({ previewBanner: true })).toBe(true)
  })
})
