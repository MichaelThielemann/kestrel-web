import { computed, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useNuxtApp } from '#app'
import type { AdminSchema, InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import manifestFixture from '../../../../utils/__fixtures__/insights-manifest.json'
import ModulePage from './[...name].vue'
import { clearInsightsState } from '#kestrel-admin/composables/useInsights'

const manifest = boundaryCast<InsightsManifest>(manifestFixture, 'json')

const { rawSchemaState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  return { rawSchemaState: { capabilities } }
})
const schemaState = reactive(rawSchemaState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: schemaState.capabilities,
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useRoute', () => () => ({
  params: { name: ['authn', 'multi'] },
  query: {},
  path: '/admin/insights/modules',
  fullPath: '/admin/insights/modules',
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

describe('the insights module page opened directly', () => {
  afterEach(() => {
    schemaState.capabilities = {}
    clearInsightsState()
  })

  it('names the module and shows a loading line, not a missing module, until the first answer', async () => {
    schemaState.capabilities = { insightsManifest: { method: 'GET', path: '/admin/insights/manifest' } }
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
          return manifest
        },
      }),
    )

    const wrapper = await mountSuspended(ModulePage, { route: { path: '/admin/insights/modules/authn/multi' } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('h1').text()).toBe('authn/multi')
    expect(wrapper.get('.ui-loading-text').text()).toBe(en['common.loading'])
    expect(wrapper.find('.ui-empty').exists()).toBe(false)

    release()
    await vi.waitFor(() => expect(wrapper.find('.insights-module__head').exists()).toBe(true))
    expect(wrapper.find('.insights-module__loading').exists()).toBe(false)
  })
})

describe('the insights module page', () => {
  afterEach(() => {
    schemaState.capabilities = {}
    clearInsightsState()
  })

  it('heads configuration, steps and pipelines like the panels of the other views, their tables at the panel edges', async () => {
    schemaState.capabilities = { insightsManifest: { method: 'GET', path: '/admin/insights/manifest' } }
    const unregister = registerEndpoint('/api/admin/insights/manifest', { method: 'GET', handler: () => manifest })
    const wrapper = await mountSuspended(ModulePage)

    const panels = wrapper.findAll('.ui-panel')
    expect(panels.map((panel) => panel.get('.ui-panel__head h2').text())).toEqual([
      en['insights.tabs.config'],
      en['insights.stepsTitle'],
      en['insights.pipelinesUsingModule'],
    ])
    expect(panels.map((panel) => panel.find('.ui-panel__body--flush').exists())).toEqual([true, false, true])
    wrapper.unmount()
    unregister()
  })

  it('shows the empty state where the module has no variables, no steps and no pipeline', async () => {
    schemaState.capabilities = { insightsManifest: { method: 'GET', path: '/admin/insights/manifest' } }
    const bare = {
      ...manifest,
      steps: [],
      pipelines: [],
      modules: manifest.modules.map((module) => ({ ...module, config: { ...module.config, variables: [] } })),
    }
    const unregister = registerEndpoint('/api/admin/insights/manifest', { method: 'GET', handler: () => bare })
    const wrapper = await mountSuspended(ModulePage)

    expect(wrapper.findAll('.ui-panel .ui-empty .ui-empty__title').map((title) => title.text())).toEqual([
      en['insights.noVariables'],
      en['insights.noSteps'],
      en['insights.noPipelines'],
    ])
    wrapper.unmount()
    unregister()
  })
})
