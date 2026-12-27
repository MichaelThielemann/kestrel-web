import { defineComponent, h, nextTick, ref } from 'vue'
import { getQuery } from 'h3'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePreviewSiteLocale, useSiteLocale, useSiteSettings } from './useSite'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'

describe('useSiteSettings', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    clearNuxtData()
  })

  it("stores the settings per locale and reads the new locale's settings when the locale changes", async () => {
    const requested: string[] = []
    unregisterAll.push(
      registerEndpoint('/api/settings', {
        method: 'GET',
        handler: (event) => {
          const locale = String(getQuery(event).locale)
          requested.push(locale)
          return { id: 's1', createdAt: 0, updatedAt: 0, title: `Title ${locale}` }
        },
      }),
    )
    const locale = ref('de')
    let title: () => string | undefined = () => undefined
    await mountSuspended(
      defineComponent({
        async setup() {
          const { data } = await useSiteSettings(locale)
          title = () => data.value.title
          return () => h('div')
        },
      }),
    )

    expect(title()).toBe('Title de')
    expect(useNuxtData('site:settings:de').data.value).toMatchObject({ title: 'Title de' })
    expect(useNuxtData('site:settings').data.value).toBeUndefined()

    locale.value = 'en'
    await nextTick()
    await vi.waitFor(() => expect(title()).toBe('Title en'))
    expect(useNuxtData('site:settings:en').data.value).toMatchObject({ title: 'Title en' })
    expect(requested).toEqual(['de', 'en'])
  })

  it('sets the error of a 5xx and keeps the empty settings as data, and stays quiet about a 404', async () => {
    unregisterAll.push(
      registerEndpoint('/api/settings', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 503
          return { error: 'down', code: 'INTERNAL', retryable: true }
        },
      }),
    )
    const locale = ref('de')
    let seen: { title: string | undefined; failure: unknown } = { title: undefined, failure: undefined }
    await mountSuspended(
      defineComponent({
        async setup() {
          const { data, error } = await useSiteSettings(locale)
          seen = { title: data.value.title, failure: error.value }
          return () => h('div')
        },
      }),
    )

    expect(seen.title).toBeFalsy()
    expect(apiErrorStatus(seen.failure)).toBe(503)

    clearNuxtData()
    unregisterAll.push(
      registerEndpoint('/api/settings', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { error: 'none', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )
    await mountSuspended(
      defineComponent({
        async setup() {
          const { error } = await useSiteSettings(ref('en'))
          seen = { title: undefined, failure: error.value }
          return () => h('div')
        },
      }),
    )
    expect(seen.failure).toBeUndefined()
  })
})

describe('useSiteLocale', () => {
  afterEach(() => {
    usePreviewSiteLocale().value = null
  })

  async function localeOn(route: string): Promise<string> {
    let seen = ''
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          const locale = useSiteLocale()
          return () => h('div', (seen = locale.value))
        },
      }),
      { route },
    )
    wrapper.unmount()
    return seen
  }

  it('takes the preview language only on the preview route', async () => {
    usePreviewSiteLocale().value = 'en'
    expect(await localeOn('/_preview/abc')).toBe('en')
  })

  it('lets the path decide once the preview language lingers into another route', async () => {
    usePreviewSiteLocale().value = 'en'
    expect(await localeOn('/ueber-uns')).toBe('de')
  })
})
