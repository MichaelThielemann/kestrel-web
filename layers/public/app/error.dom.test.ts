import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from './error.vue'

describe('the error page', () => {
  afterEach(() => {
    document.body.classList.remove('site-body')
  })

  it("marks the body as the site's while it shows an error of a site page", async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 404 } },
      route: '/fehlt',
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(document.body.classList.contains('site-body')).toBe(true))
    wrapper.unmount()
    await vi.waitFor(() => expect(document.body.classList.contains('site-body')).toBe(false))
  })

  it('leaves the body alone for an error on an admin page', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      props: { error: { statusCode: 500 } },
      route: '/admin/pages',
      attachTo: document.body,
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.body.classList.contains('site-body')).toBe(false)
    wrapper.unmount()
  })

  describe('focus', () => {
    afterEach(() => {
      useNuxtApp().isHydrating = false
    })

    it('moves the focus to the main landmark when it appears after a client navigation', async () => {
      const wrapper = await mountSuspended(ErrorPage, {
        props: { error: { statusCode: 404 } },
        route: '/fehlt',
        attachTo: document.body,
      })
      const main = wrapper.get('main#site-main')
      expect(main.attributes('tabindex')).toBe('-1')
      await vi.waitFor(() => expect(document.activeElement).toBe(main.element))
      wrapper.unmount()
    })

    it('leaves the focus alone while the page is still hydrating', async () => {
      useNuxtApp().isHydrating = true
      const wrapper = await mountSuspended(ErrorPage, {
        props: { error: { statusCode: 404 } },
        route: '/fehlt',
        attachTo: document.body,
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(document.activeElement).not.toBe(wrapper.get('main#site-main').element)
      wrapper.unmount()
    })

    it('leaves the focus alone for an error on an admin page', async () => {
      const wrapper = await mountSuspended(ErrorPage, {
        props: { error: { statusCode: 500 } },
        route: '/admin/pages',
        attachTo: document.body,
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(document.activeElement).not.toBe(wrapper.get('main#site-main').element)
      wrapper.unmount()
    })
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
      const wrapper = await mountError(
        { statusCode: 500, statusMessage: 'Site unavailable', message: 'connect ECONNREFUSED' },
        '/fehlt',
      )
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

  describe('after a failed client navigation', () => {
    afterEach(() => {
      window.history.replaceState(null, '', '/')
      useNuxtApp().isHydrating = false
    })

    it('takes language and home link from the address of the failed target, not the previous route', async () => {
      useNuxtApp().isHydrating = false
      const failedNavigation = defineComponent({
        setup() {
          window.history.replaceState(null, '', '/en/missing')
          return () => h(ErrorPage, { error: { statusCode: 404 } })
        },
      })
      const wrapper = await mountSuspended(failedNavigation, { route: '/vorherige', attachTo: document.body })
      expect(useRoute().path).toBe('/vorherige')
      expect(wrapper.find('h1').text()).toBe('Page not found')
      expect(wrapper.find('a.site-error__link').attributes('href')).toBe('/en')
      wrapper.unmount()
    })

    it('follows the address of a second failed navigation while it stays mounted', async () => {
      useNuxtApp().isHydrating = false
      window.history.replaceState(null, '', '/en/missing')
      const error = ref<{ statusCode: number }>({ statusCode: 404 })
      const wrapper = await mountSuspended(
        defineComponent({ setup: () => () => h(ErrorPage, { error: error.value }) }),
        { route: '/en/missing', attachTo: document.body },
      )
      expect(wrapper.find('h1').text()).toBe('Page not found')
      window.history.replaceState(null, '', '/fehlt')
      error.value = { statusCode: 404 }
      await vi.waitFor(() => expect(wrapper.find('h1').text()).toBe('Seite nicht gefunden'))
      expect(wrapper.find('a.site-error__link').attributes('href')).toBe('/')
      wrapper.unmount()
    })
  })

  describe('for a failure of the site', () => {
    async function mountError(error: { statusCode?: number; data?: unknown }, route: string) {
      return mountSuspended(ErrorPage, { props: { error }, route, attachTo: document.body })
    }

    it('adds a retry hint, a reload action and the request id for a 5xx', async () => {
      const wrapper = await mountError({ statusCode: 503, data: { requestId: 'a1b2c3d4e5f6' } }, '/fehlt')
      expect(wrapper.find('.site-error__hint').text()).toBe('Bitte versuchen Sie es später erneut.')
      expect(wrapper.find('button.site-error__link').text()).toBe('Seite neu laden')
      expect(wrapper.find('.site-error__reference').text()).toBe('Support-Referenz: a1b2c3d4e5f6')
      expect(wrapper.find('a.site-error__link').exists()).toBe(true)
      wrapper.unmount()
    })

    it('says the same in English on an English route', async () => {
      const wrapper = await mountError({ statusCode: 500, data: { requestId: 'a1b2c3d4e5f6' } }, '/en/missing')
      expect(wrapper.find('.site-error__hint').text()).toBe('Please try again later.')
      expect(wrapper.find('button.site-error__link').text()).toBe('Reload page')
      expect(wrapper.find('.site-error__reference').text()).toBe('Support reference: a1b2c3d4e5f6')
      wrapper.unmount()
    })

    it('offers no reload, hint or reference for an expected error', async () => {
      for (const statusCode of [404, 403, 400]) {
        const wrapper = await mountError({ statusCode, data: { requestId: 'a1b2c3d4e5f6' } }, '/fehlt')
        expect(wrapper.find('.site-error__hint').exists()).toBe(false)
        expect(wrapper.find('button.site-error__link').exists()).toBe(false)
        expect(wrapper.find('.site-error__reference').exists()).toBe(false)
        wrapper.unmount()
      }
    })

    it('shows no reference line for a 5xx without an id', async () => {
      const wrapper = await mountError({ statusCode: 500 }, '/fehlt')
      expect(wrapper.find('.site-error__reference').exists()).toBe(false)
      wrapper.unmount()
    })
  })
})
