import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useEditFormLocale } from './useEditFormLocale'
import { messageOf } from '../utils/display-text'
import type { ActionDeps } from '../actions/types'
import type { Document } from '#kestrel-admin/types/api'

function documentWith(translations: Record<string, boolean>): Document {
  return { id: 'p1', createdAt: 0, updatedAt: 0, _translations: translations }
}

function deps(overrides: Partial<ActionDeps> = {}): ActionDeps {
  return {
    api: vi.fn(),
    t: (key: string) => key,
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities: {
      has: vi.fn(() => true),
      route: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasPipeline: vi.fn(() => true),
      pipelineRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasVerb: vi.fn(() => true),
      verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/articles/p1' })),
      maxLimit: vi.fn(() => undefined),
      verbMaxLimit: vi.fn(() => undefined),
    },
    ...overrides,
  }
}

function stateWith(stored: Record<string, boolean>, translated: Record<string, boolean> = stored) {
  const locales = Object.fromEntries(
    Object.entries(stored).map(([loc, there]) => [
      loc,
      { translated: translated[loc] === true, stored: there, changedAt: null, basedOn: null, stale: false },
    ]),
  )
  return { id: 'p1', source: 'en', sourceChangedAt: null, locales }
}

function frenchForm(overrides: Partial<ActionDeps> = {}) {
  return useEditFormLocale({
    deps: deps(overrides),
    collection: 'articles',
    id: 'p1',
    mode: ref('multi'),
    translatable: ref(true),
    locale: ref('fr'),
    primaryLocale: ref('en'),
    contentLocales: ref(['en', 'fr']),
  })
}

describe('useEditFormLocale', () => {
  it('reports a language as missing when the translation state says nothing is stored in it', async () => {
    const form = frenchForm({ api: vi.fn().mockResolvedValue(stateWith({ en: true, fr: false })) })
    form.setTranslations(documentWith({ en: true, fr: false }))
    await form.refreshState()

    expect(form.missingTranslation.value).toBe(true)
    expect(form.showCopyTranslation.value).toBe(true)
  })

  it('counts a language that was stored as there, though it lacks what makes it translated', async () => {
    const form = frenchForm({
      api: vi.fn().mockResolvedValue(stateWith({ en: true, fr: true }, { en: true, fr: false })),
    })
    form.setTranslations(documentWith({ en: true, fr: false }))
    await form.refreshState()

    expect(form.stored.value).toEqual({ en: true, fr: true })
    expect(form.missingTranslation.value).toBe(false)
    expect(form.showCopyTranslation.value).toBe(false)
  })

  it('claims nothing about a language before the translation state has answered, or when it cannot be read', async () => {
    const api = vi.fn().mockRejectedValue(new Error('offline'))
    const form = frenchForm({ api })
    form.setTranslations(documentWith({ en: true, fr: false }))

    expect(form.missingTranslation.value).toBe(false)
    expect(form.showCopyTranslation.value).toBe(false)

    await form.refreshState()

    expect(form.stored.value).toEqual({})
    expect(form.missingTranslation.value).toBe(false)
    expect(form.showCopyTranslation.value).toBe(false)
  })

  it('forgets what was stored when a new row arrives, and takes no answer asked for before it', async () => {
    let answer: (state: unknown) => void = () => {}
    const api = vi
      .fn()
      .mockResolvedValueOnce(stateWith({ en: true, fr: false }))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = resolve
          }),
      )
    const form = frenchForm({ api })
    await form.refreshState()
    expect(form.missingTranslation.value).toBe(true)

    const late = form.refreshState()
    form.setTranslations(documentWith({ en: true, fr: true }))
    answer(stateWith({ en: true, fr: false }))
    await late

    expect(form.missingTranslation.value).toBe(false)
  })

  it('offers the primary locale as the copy source when it already has content', () => {
    const locale = ref('fr')
    const form = useEditFormLocale({
      deps: deps(),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale,
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr', 'de']),
    })

    form.setTranslations(documentWith({ en: true, fr: false, de: true }))

    expect(form.copySourceLocales.value).toEqual(['en', 'de'])
    expect(form.copySourceDefault.value).toBe('en')
  })

  it('hides the copy-translation prompt once a translation has been copied', async () => {
    const form = frenchForm({ api: vi.fn().mockResolvedValue(stateWith({ en: true, fr: false })) })
    form.setTranslations(documentWith({ en: true, fr: false }))
    await form.refreshState()
    expect(form.showCopyTranslation.value).toBe(true)

    form.markCopied()

    expect(form.showCopyTranslation.value).toBe(false)
  })

  it('does not load a primary title for a new, untranslatable, or single-mode record', async () => {
    const api = vi.fn()
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'new',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(api).not.toHaveBeenCalled()
    expect(form.primaryTitle.value).toBe('')
  })

  it('loads the primary-locale title for a translatable record shown in another locale', async () => {
    const api = vi.fn().mockResolvedValue({ title: 'Hello' })
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(form.primaryTitle.value).toBe('Hello')
  })

  it('names the primary version of a record without a title by its first text field', async () => {
    const form = useEditFormLocale({
      deps: deps({ api: vi.fn().mockResolvedValue({ floor: 3, name: 'Planning' }) }),
      collection: 'departments',
      id: 'd1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
      fields: ref({ floor: { type: 'number' }, name: { type: 'text' } }),
    })

    await form.loadTranslationContext()

    expect(form.primaryTitle.value).toBe('Planning')
  })

  it('keeps the whole primary-locale document as the source of a translation', async () => {
    const api = vi
      .fn()
      .mockImplementation((_route: unknown, options?: { query?: { locale?: string } }) =>
        Promise.resolve(options?.query?.locale === 'en' ? { id: 'p1', title: 'Hello', teaser: 'Hi' } : { locales: {} }),
      )
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(form.source.value).toMatchObject({ title: 'Hello', teaser: 'Hi' })
  })

  it('says when the source could not be read and still has no source then', async () => {
    const api = vi.fn().mockRejectedValue(
      Object.assign(new Error('offline'), {
        statusCode: 500,
        data: { error: 'offline', code: 'INTERNAL', retryable: false },
      }),
    )
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(form.source.value).toBeNull()
    expect(messageOf(form.sourceFailure.value)).toBe('error.detail')
  })

  it('names the cause the server gives a failed read of the source after what failed', async () => {
    const failed = Object.assign(new Error('boom'), {
      statusCode: 500,
      data: {
        error: 'boom',
        code: 'INTERNAL',
        retryable: false,
        step: 'persistence.load',
        details: { reason: 'storage-io-failed' },
      },
    })
    const form = useEditFormLocale({
      deps: deps({
        api: vi.fn().mockRejectedValue(failed),
        t: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key),
      }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(messageOf(form.sourceFailure.value)).toMatch(/editor\.translationSourceFailed.*reason\./)
  })

  it('keeps the error id of a failed read of the source apart from its sentence', async () => {
    const failed = Object.assign(new Error('boom'), {
      statusCode: 500,
      data: { error: 'boom', code: 'INTERNAL', retryable: false },
      options: { headers: new Headers({ 'x-request-id': 'a1b2c3d4e5f6' }) },
    })
    const form = useEditFormLocale({
      deps: deps({ api: vi.fn().mockRejectedValue(failed) }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(form.sourceFailure.value).toMatchObject({ technical: [{ errorId: 'a1b2c3d4e5f6' }] })
  })

  it('treats a source that does not exist as no source, not as a failure, and reads it again on request', async () => {
    const missing = Object.assign(new Error('not found'), {
      statusCode: 404,
      data: { error: 'not found', code: 'NOT_FOUND', retryable: false },
    })
    const api = vi.fn().mockRejectedValueOnce(missing).mockResolvedValue({ id: 'p1', title: 'Hello' })
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()
    expect(form.source.value).toBeNull()
    expect(form.sourceFailure.value).toBe('')

    await form.retrySource()
    expect(form.source.value).toMatchObject({ title: 'Hello' })
  })

  it('reports which locales are older than the primary language, and none when the state cannot be read', async () => {
    const state = {
      id: 'p1',
      source: 'en',
      sourceChangedAt: 5,
      locales: {
        en: { translated: true, stored: true, changedAt: 5, basedOn: null, stale: false },
        fr: { translated: true, stored: true, changedAt: 1, basedOn: 1, stale: true },
      },
    }
    const api = vi.fn().mockResolvedValueOnce(state).mockRejectedValueOnce(new Error('offline'))
    const form = useEditFormLocale({
      deps: deps({ api }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.refreshState()
    expect(form.staleByLocale.value).toEqual({ en: false, fr: true })
    expect(form.currentStale.value).toBe(true)

    await form.refreshState()
    expect(form.staleByLocale.value).toEqual({})
    expect(form.currentStale.value).toBe(false)
  })

  it('does not ask for a state when the server has no such verb', async () => {
    const api = vi.fn()
    const form = useEditFormLocale({
      deps: deps({
        api,
        capabilities: {
          ...deps().capabilities,
          hasVerb: vi.fn((_collection: string, verb: string) => verb !== 'translationState'),
        },
      }),
      collection: 'articles',
      id: 'p1',
      mode: ref('multi'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.refreshState()

    expect(api).not.toHaveBeenCalled()
    expect(form.currentStale.value).toBe(false)
  })

  it('reads the source and the state of a single collection by its own routes', async () => {
    const state = {
      id: 'site',
      source: 'en',
      sourceChangedAt: 5,
      locales: {
        en: { translated: true, changedAt: 5, basedOn: null, stale: false },
        fr: { translated: true, stored: true, changedAt: 1, basedOn: 1, stale: true },
      },
    }
    const verbs: string[] = []
    const api = vi
      .fn()
      .mockImplementation((route: { path: string }) =>
        Promise.resolve(route.path.includes('translations') ? state : { title: 'Site', updatedAt: 1 }),
      )
    const verbRoute = vi.fn((_collection: string, verb: string) => {
      verbs.push(verb)
      return {
        method: 'GET' as const,
        path: verb === 'translationState' ? '/admin/translations/of/site' : '/admin/site',
      }
    })
    const form = useEditFormLocale({
      deps: deps({ api, capabilities: { ...deps().capabilities, hasVerb: vi.fn(() => true), verbRoute } }),
      collection: 'site',
      id: 'site',
      mode: ref('single'),
      translatable: ref(true),
      locale: ref('fr'),
      primaryLocale: ref('en'),
      contentLocales: ref(['en', 'fr']),
    })

    await form.loadTranslationContext()

    expect(verbs).toContain('getAny')
    expect(verbs).toContain('translationState')
    expect(form.primaryTitle.value).toBe('Site')
    expect(form.currentStale.value).toBe(true)
  })
})
