import { computed, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import ModulePage from './[...name].vue'
import { clearInsightsState } from '#kestrel-admin/composables/useInsights'

const { rawSchemaState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  return { rawSchemaState: { capabilities } }
})
const schemaState = reactive(rawSchemaState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({ locales: { all: ['en'], primary: 'en', prefixPrimary: false }, collections: [], features: [], capabilities: schemaState.capabilities })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('the insights module page without the manifest capability', () => {
  afterEach(() => {
    schemaState.capabilities = {}
  })

  it('shows the capability-unavailable text, no error alert and sends no manifest request', async () => {
    const manifestRequest = vi.fn(() => ({}))
    registerEndpoint('/api/admin/insights/manifest', { method: 'GET', handler: manifestRequest })

    const wrapper = await mountSuspended(ModulePage, { route: { path: '/admin/insights/modules/authn/multi' } })

    expect(wrapper.get('.insights-module__missing').text()).toBe(en['capability.unavailable'])
    expect(wrapper.get('h1').text()).toBe(en['insights.title'])
    expect(wrapper.get('.record-title__back').attributes('href')).toBe('/admin')
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    expect(manifestRequest).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('the insights module page whose manifest could not be loaded', () => {
  afterEach(() => {
    schemaState.capabilities = {}
    clearInsightsState()
  })

  it('offers to try again, and leaves the error behind once it can', async () => {
    schemaState.capabilities = { insightsManifest: { method: 'GET', path: '/admin/insights/manifest' } }
    let failing = true
    const unregister = registerEndpoint('/api/admin/insights/manifest', {
      method: 'GET',
      handler: (event) => {
        if (!failing) return { core: { version: '7.0.0' }, modules: [], pipelines: [], triggers: [], warnings: [] }
        event.node.res.statusCode = 500
        return { error: 'down', code: 'INTERNAL', retryable: false }
      },
    })
    const wrapper = await mountSuspended(ModulePage, { route: { path: '/admin/insights/modules/authn/multi' } })
    const retry = wrapper.get('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    wrapper.unmount()
    unregister()
  })
})
