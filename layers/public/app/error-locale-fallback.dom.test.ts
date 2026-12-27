import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from './error.vue'
import PreviewPage from './pages/_preview/[key].vue'

vi.mock('~~/shared/model', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  defaultLocale: 'fr',
  locales: ['fr', 'en'],
}))

describe('the error page of a site whose default language has no built-in text', () => {
  afterEach(() => {
    document.body.classList.remove('site-body')
  })

  it('shows the English text under lang="en" for a 404 on a default-language path', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 404 } },
      route: '/fehlt',
      attachTo: document.body,
    })
    expect(wrapper.find('h1').text()).toBe('Page not found')
    expect(wrapper.find('a.site-error__link').text()).toBe('Back to homepage')
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'))
    wrapper.unmount()
  })

  it('shows the English text under lang="en" for an error below /admin', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 500 } },
      route: '/admin/x',
      attachTo: document.body,
    })
    expect(wrapper.find('h1').text()).toBe('Site temporarily unavailable')
    expect(wrapper.find('a.site-error__link').attributes('href')).toBe('/admin')
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'))
    wrapper.unmount()
  })

  it('shows the English title for a 404', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 404 } },
      route: '/fehlt',
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(document.title).toBe('Page not found'))
    wrapper.unmount()
  })
})

describe('the preview of a site whose default language has no built-in text', () => {
  afterEach(() => {
    sessionStorage.clear()
  })

  it('shows the English banner for a page without a snapshot locale', async () => {
    registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) })
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/none' })
    await vi.waitFor(() => expect(wrapper.find('h1').text()).toBe('No preview available'))
    expect(wrapper.find('.preview-page__banner').text()).toBe('Preview — unsaved changes, not published')
    wrapper.unmount()
  })
})
