import { computed, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import ModulePage from './[...name].vue'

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
    expect(wrapper.get('.insights-module__back').attributes('href')).toBe('/admin')
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    expect(manifestRequest).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
