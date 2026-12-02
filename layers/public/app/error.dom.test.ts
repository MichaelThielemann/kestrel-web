import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from './error.vue'

describe('the error page', () => {
  afterEach(() => {
    document.body.classList.remove('site-body')
  })

  it('marks the body as the site\'s while it shows an error of a site page', async () => {
    const wrapper = await mountSuspended(ErrorPage, { props: { error: { statusCode: 404 } }, route: '/fehlt', attachTo: document.body })
    await vi.waitFor(() => expect(document.body.classList.contains('site-body')).toBe(true))
    wrapper.unmount()
    await vi.waitFor(() => expect(document.body.classList.contains('site-body')).toBe(false))
  })

  it('leaves the body alone for an error on an admin page', async () => {
    const wrapper = await mountSuspended(ErrorPage, { props: { error: { statusCode: 500 } }, route: '/admin/pages', attachTo: document.body })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.body.classList.contains('site-body')).toBe(false)
    wrapper.unmount()
  })

  describe('on a German route', () => {
    async function mountError(error: { statusCode?: number; statusMessage?: string; message?: string }, route: string) {
      return mountSuspended(ErrorPage, { props: { error }, route, attachTo: document.body })
    }

    afterEach(() => {
      document.title = ''
    })

    it('titles a 404 in the language of the page', async () => {
      const wrapper = await mountError({ statusCode: 404 }, '/fehlt')
      expect(wrapper.find('h1').text()).toBe('Seite nicht gefunden')
      await vi.waitFor(() => expect(document.title).toBe('Seite nicht gefunden'))
      expect(document.documentElement.lang).toBe('de')
      wrapper.unmount()
    })

    it('titles an English route in English', async () => {
      const wrapper = await mountError({ statusCode: 404 }, '/en/missing')
      await vi.waitFor(() => expect(document.title).toBe('Page not found'))
      expect(document.documentElement.lang).toBe('en')
      wrapper.unmount()
    })

    it('shows the translated unavailable text for a 500 and no server wording or status code', async () => {
      const wrapper = await mountError({ statusCode: 500, statusMessage: 'Site unavailable', message: 'connect ECONNREFUSED' }, '/fehlt')
      expect(wrapper.find('h1').text()).toBe('Website vorübergehend nicht erreichbar')
      await vi.waitFor(() => expect(document.title).toBe('Website vorübergehend nicht erreichbar'))
      expect(wrapper.find('h1').text()).not.toContain('Site unavailable')
      expect(wrapper.find('.site-error__code').exists()).toBe(false)
      wrapper.unmount()
    })

    it('shows the translated access text for a 403 and the generic text for another status', async () => {
      const forbidden = await mountError({ statusCode: 403, statusMessage: 'Forbidden' }, '/fehlt')
      expect(forbidden.find('h1').text()).toBe('Zugriff nicht erlaubt')
      forbidden.unmount()
      const other = await mountError({ statusCode: 400, statusMessage: 'Bad Request' }, '/fehlt')
      expect(other.find('h1').text()).toBe('Es ist ein Fehler aufgetreten')
      other.unmount()
    })

    it('titles the link home in the language of the page', async () => {
      const wrapper = await mountError({ statusCode: 404 }, '/fehlt')
      expect(wrapper.find('a.site-error__link').text()).toBe('Zur Startseite')
      wrapper.unmount()
    })
  })
})
