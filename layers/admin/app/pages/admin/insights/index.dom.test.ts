import { computed } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useNuxtApp } from '#app'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { clearInsightsState } from '#kestrel-admin/composables/useInsights'
import InsightsPage from './index.vue'

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { insightsManifest: { method: 'GET', path: '/admin/insights/manifest' } },
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('the insights page whose manifest could not be loaded', () => {
  afterEach(() => clearInsightsState())

  it('offers to try again, and shows its tabs once it can', async () => {
    let failing = true
    const unregister = registerEndpoint('/api/admin/insights/manifest', {
      method: 'GET',
      handler: (event) => {
        if (!failing) return { core: { version: '7.0.0' }, modules: [], pipelines: [], triggers: [], warnings: [] }
        event.node.res.statusCode = 500
        return { error: 'down', code: 'INTERNAL', retryable: false }
      },
    })
    const wrapper = await mountSuspended(InsightsPage, { route: '/admin/insights', attachTo: document.body })
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('tab'))
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true')
    wrapper.unmount()
    unregister()
  })
})

describe('the insights page opened directly', () => {
  afterEach(() => clearInsightsState())

  it('shows its title and a loading line until the first answer', async () => {
    const app = useNuxtApp()
    const before = app.isHydrating
    app.isHydrating = true
    onTestFinished(() => {
      app.isHydrating = before
    })
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    onTestFinished(
      registerEndpoint('/api/admin/insights/manifest', {
        method: 'GET',
        handler: async () => {
          await gate
          return { core: { version: '7.0.0' }, modules: [], pipelines: [], triggers: [], warnings: [] }
        },
      }),
    )

    const wrapper = await mountSuspended(InsightsPage, { route: '/admin/insights', attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('h1').text()).toBe(en['insights.title'])
    expect(wrapper.get('.ui-loading-text').text()).toBe(en['common.loading'])
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)

    release()
    await vi.waitFor(() => expect(wrapper.find('[role="tablist"]').exists()).toBe(true))
    expect(wrapper.find('.insights__loading').exists()).toBe(false)
  })
})
