import { afterEach, describe, expect, it } from 'vitest'
import {
  clearTextSuggestionProviders,
  registerTextSuggestionProvider,
  resolveTextSuggestionProvider,
  suggestedFieldsOf,
  type TextSuggestionProvider,
} from './text-suggestions'

function provider(over: Partial<TextSuggestionProvider> = {}): TextSuggestionProvider {
  return {
    id: 'one',
    tool: 'Test tool',
    model: 'model-1',
    locales: ['en'],
    contentTypes: ['image/*'],
    suggest: () => Promise.resolve({}),
    ...over,
  }
}

describe('text suggestion providers', () => {
  afterEach(() => clearTextSuggestionProviders())

  it('offers nothing while no provider is registered', () => {
    expect(resolveTextSuggestionProvider('image/png', 'en')).toBeUndefined()
  })

  it('resolves a provider only for a language and a content type it names', () => {
    registerTextSuggestionProvider(provider({ contentTypes: ['image/*', 'application/pdf'] }))
    expect(resolveTextSuggestionProvider('image/png', 'en')?.id).toBe('one')
    expect(resolveTextSuggestionProvider('application/pdf', 'en')?.id).toBe('one')
    expect(resolveTextSuggestionProvider('image/png', 'de')).toBeUndefined()
    expect(resolveTextSuggestionProvider('video/mp4', 'en')).toBeUndefined()
  })

  it('matches an exact content type without treating it as a family', () => {
    registerTextSuggestionProvider(provider({ contentTypes: ['image/png'] }))
    expect(resolveTextSuggestionProvider('image/png', 'en')?.id).toBe('one')
    expect(resolveTextSuggestionProvider('image/jpeg', 'en')).toBeUndefined()
  })

  it('replaces a provider registered again under the same id', () => {
    registerTextSuggestionProvider(provider({ locales: ['en'] }))
    registerTextSuggestionProvider(provider({ locales: ['de'] }))
    expect(resolveTextSuggestionProvider('image/png', 'en')).toBeUndefined()
    expect(resolveTextSuggestionProvider('image/png', 'de')?.id).toBe('one')
  })

  it('fills alt and description unless the provider names its fields', () => {
    expect(suggestedFieldsOf(provider())).toEqual(['alt', 'description'])
    expect(suggestedFieldsOf(provider({ fields: ['alt', 'title'] }))).toEqual(['alt', 'title'])
  })
})
