import { computed, defineComponent, h, ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { siteDescriptionOf, useSiteDescription } from './useSiteDescription'

const { schema, apiCalls, apiHandler } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      {
        name: 'settings',
        mode: 'single',
        translatable: true,
        routed: false,
        published: false,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: false,
        placement: 'rail',
        fields: {},
        capabilities: { get: { method: 'GET', path: '/settings' } },
      },
    ],
    features: [],
    capabilities: {},
  }
  const apiCalls: string[] = []
  const apiHandler = { fn: (_locale: string): Promise<unknown> => Promise.resolve({}) }
  return { schema, apiCalls, apiHandler }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (_route: { path: string }, options?: { query?: { locale?: string } }) => {
  const locale = options?.query?.locale ?? ''
  apiCalls.push(locale)
  return apiHandler.fn(locale)
})

async function mountProbe(locale = ref('de')) {
  let site: ReturnType<typeof useSiteDescription> | undefined
  const Probe = defineComponent({
    setup() {
      site = useSiteDescription(locale)
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe)
  if (!site) throw new Error('expected useSiteDescription to run during setup')
  return { wrapper, description: site.text, status: site.status, locale }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('useSiteDescription', () => {
  afterEach(() => {
    apiCalls.splice(0)
  })

  it('trims the description of a settings document and treats anything else as empty', () => {
    expect(siteDescriptionOf({ description: '  A site  ' })).toBe('A site')
    expect(siteDescriptionOf({})).toBe('')
  })

  it('loads once per mount and shows a description that changed in between on the next mount', async () => {
    apiHandler.fn = () => Promise.resolve({ description: 'Old description' })
    const first = await mountProbe()
    await settle()
    expect(first.description.value).toBe('Old description')
    expect(apiCalls).toEqual(['de'])
    first.wrapper.unmount()

    apiHandler.fn = () => Promise.resolve({ description: 'New description' })
    const second = await mountProbe()
    await settle()
    expect(apiCalls).toEqual(['de', 'de'])
    expect(second.description.value).toBe('New description')
    second.wrapper.unmount()
  })

  it('loads each locale once within a mount', async () => {
    apiHandler.fn = (locale) => Promise.resolve({ description: `Text ${locale}` })
    const { wrapper, description, locale } = await mountProbe()
    await settle()
    locale.value = 'en'
    await settle()
    expect(description.value).toBe('Text en')
    locale.value = 'de'
    await settle()
    expect(description.value).toBe('Text de')
    expect(apiCalls).toEqual(['de', 'en'])
    wrapper.unmount()
  })

  it('stays empty after a failed load and loads again on the next mount', async () => {
    apiHandler.fn = () => Promise.reject(new Error('offline'))
    const first = await mountProbe()
    await settle()
    expect(first.description.value).toBe('')
    first.wrapper.unmount()

    apiHandler.fn = () => Promise.resolve({ description: 'Back again' })
    const second = await mountProbe()
    await settle()
    expect(apiCalls).toEqual(['de', 'de'])
    expect(second.description.value).toBe('Back again')
    second.wrapper.unmount()
  })

  it('reports loading while the request is open, then ready, and failed after an error', async () => {
    let answer: (value: unknown) => void = () => {}
    apiHandler.fn = () =>
      new Promise((resolve) => {
        answer = resolve
      })
    const first = await mountProbe()
    expect(first.status.value).toBe('loading')
    answer({ description: 'Text' })
    await settle()
    expect(first.status.value).toBe('ready')
    first.wrapper.unmount()

    apiHandler.fn = () => Promise.reject(new Error('offline'))
    const second = await mountProbe()
    await settle()
    expect(second.status.value).toBe('failed')
    expect(second.description.value).toBe('')
    second.wrapper.unmount()
  })

  it('retries a locale whose load failed when the locale is selected again', async () => {
    apiHandler.fn = () => Promise.reject(new Error('offline'))
    const { wrapper, description, locale } = await mountProbe()
    await settle()
    locale.value = 'en'
    await settle()
    apiHandler.fn = () => Promise.resolve({ description: 'Text de' })
    locale.value = 'de'
    await settle()
    expect(apiCalls).toEqual(['de', 'en', 'de'])
    expect(description.value).toBe('Text de')
    wrapper.unmount()
  })
})
