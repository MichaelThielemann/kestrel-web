import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from './error.vue'
import PreviewPage from './pages/_preview/[key].vue'
import { useSiteLocale } from './composables/useSite'

vi.mock('~~/shared/model', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  defaultLocale: 'fr',
  locales: ['fr', 'en', 'nl'],
}))

vi.mock('#kestrel/consumer-site-i18n', () => ({
  default: {
    fr: {
      notFound: 'Page introuvable',
      home: "Retour à l'accueil",
      previewBanner: 'Aperçu — modifications non enregistrées',
    },
  },
}))

describe("the error page with a project's texts for the default language", () => {
  afterEach(() => {
    document.body.classList.remove('site-body')
  })

  it("shows the project's texts under the language of the page, with no lang on an element in it", async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 404 } },
      route: '/fehlt',
      attachTo: document.body,
    })
    expect(wrapper.find('h1').text()).toBe('Page introuvable')
    expect(wrapper.find('a.site-error__link').text()).toBe("Retour à l'accueil")
    expect(wrapper.find('a.site-error__link').attributes('lang')).toBeUndefined()
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('fr'))
    wrapper.unmount()
  })

  it('marks a text the project did not set with the language that supplied it', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 503 } },
      route: '/fehlt',
      attachTo: document.body,
    })
    expect(wrapper.find('h1').text()).toBe('Site temporarily unavailable')
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'))
    expect(wrapper.find('a.site-error__link').text()).toBe("Retour à l'accueil")
    expect(wrapper.find('a.site-error__link').attributes('lang')).toBe('fr')
    expect(wrapper.find('.site-error__hint').attributes('lang')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows a language with no entry at all in the same fallback language as the layout and the preview', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 404 } },
      route: '/nl/fehlt',
      attachTo: document.body,
    })
    expect(wrapper.find('h1').text()).toBe('Page introuvable')
    wrapper.unmount()
  })
})

describe("the preview with a project's texts for the default language", () => {
  it("shows the project's banner and marks the built-in notice that follows it with its language", async () => {
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/none' })
    await vi.waitFor(() => expect(wrapper.find('h1').text()).toBe('No preview available'))
    expect(wrapper.find('.preview-page__banner').text()).toBe('Aperçu — modifications non enregistrées')
    expect(wrapper.find('.preview-page__banner').attributes('lang')).toBeUndefined()
    expect(wrapper.find('h1').attributes('lang')).toBe('en')
    wrapper.unmount()
  })

  it('hands the language of the previewed page to the layout, which reads it as its locale, and takes it back on leaving', async () => {
    sessionStorage.setItem(
      'kestrel:preview:p1',
      JSON.stringify({
        document: { id: 'p1', slug: 'home', title: 'Aperçu', body: [], seo: null, layout: null },
        locale: 'nl',
      }),
    )
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/p1' })
    await vi.waitFor(() => expect(wrapper.find('.site-page').exists()).toBe(true))
    expect(useSiteLocale().value).toBe('nl')
    wrapper.unmount()
    expect(useSiteLocale().value).toBe('fr')
    sessionStorage.clear()
  })
})
