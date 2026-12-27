import { computed, nextTick } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, EventDeliveryStatus } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import SystemEventsInline from './SystemEventsInline.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const { schemaState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {
    eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
    insightsManifest: { method: 'GET', path: '/admin/insights/manifest' },
  }
  return { schemaState: { capabilities } }
})

const fullCapabilities = { ...schemaState.capabilities }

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

describe('SystemEventsInline', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    vi.useRealTimers()
    schemaState.capabilities = fullCapabilities
  })

  it('shows the failed-delivery count, since when, and the last failure, each paired with its label', async () => {
    const since = Date.UTC(2026, 8, 19, 9, 0, 0)
    const lastDeadAt = Date.UTC(2026, 8, 19, 10, 0, 0)
    const status: EventDeliveryStatus = { dead: 4, scope: 'process', since, lastDeadAt }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemEventsInline)
    const dl = wrapper.get('.events-inline__facts')
    const dts = dl.findAll('dt').map((dt) => dt.text())
    const dds = dl.findAll('dd').map((dd) => dd.text())
    expect(dts).toEqual([en['events.failedInline'], en['events.since'], en['events.lastFailure']])
    expect(dds[0]).toBe('4')
    expect(dds[1]?.length).toBeGreaterThan(0)
    expect(dds[2]?.length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('links to Insights -> Live when the viewer can read insights', async () => {
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemEventsInline)
    const link = wrapper.find('a')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/admin/insights?tab=live')
    expect(link.text()).toBe(en['events.insightsLive'])
    expect(wrapper.get('.events-inline__hint').text()).toBe(
      en['events.seeInsightsAt'].replace('{place}', en['events.insightsLive']),
    )
    wrapper.unmount()
  })

  it('names the same text without a link when the viewer cannot read insights', async () => {
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemEventsInline)
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.get('.events-inline__hint').text()).toBe(
      en['events.seeInsightsAt'].replace('{place}', en['events.insightsLive']),
    )
    wrapper.unmount()
  })

  it('shows the not-available text on NOT_FOUND, not a generic error', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { error: 'not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(SystemEventsInline)
    expect(wrapper.text()).toContain(en['events.deliveryNotAvailable'])
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('loads on mount as an ordinary request and polls as background requests', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const marks: (string | undefined)[] = []
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: (event) => {
          const mark = event.node.req.headers['x-kestrel-background']
          marks.push(Array.isArray(mark) ? mark[0] : mark)
          return status
        },
      }),
    )

    const delays = spyOnTimer('setInterval')
    const wrapper = await mountSuspended(SystemEventsInline)
    expect(delays()).toContain(5000)
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(marks).toHaveLength(2))
    expect(marks).toEqual([undefined, '1'])
    wrapper.unmount()
  })

  it('loads again, as an ordinary request, on the refresh button', async () => {
    let asked = 0
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: (event) => {
          if (event.node.req.headers['x-kestrel-background'] === undefined) asked++
          return status
        },
      }),
    )

    const wrapper = await mountSuspended(SystemEventsInline)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.refresh'])
      ?.trigger('click')
    await vi.waitFor(() => expect(asked).toBe(2))
    wrapper.unmount()
  })

  it('clears its poll interval on unmount', async () => {
    vi.useFakeTimers()
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const clearSpy = vi.spyOn(globalThis, 'clearInterval')
    const wrapper = await mountSuspended(SystemEventsInline)
    wrapper.unmount()
    expect(clearSpy).toHaveBeenCalled()
    clearSpy.mockRestore()
  })

  it('keeps the same error region across polls instead of removing and re-adding it while the failure persists', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(SystemEventsInline)
    const firstAlert = wrapper.get('[role="alert"]').element
    await vi.advanceTimersByTimeAsync(5000)
    await nextTick()
    const secondAlert = wrapper.get('[role="alert"]').element
    expect(secondAlert).toBe(firstAlert)
    wrapper.unmount()
  })

  it('offers to try again when the delivery status was never loaded, and shows it once it can', async () => {
    let failing = true
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return { dead: 0, scope: 'process', since: Date.UTC(2026, 8, 19), lastDeadAt: null }
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    const wrapper = await mountSuspended(SystemEventsInline, { attachTo: document.body })
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.events-inline__facts').exists()).toBe(true))
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-panel__title')).toBe(true))
    wrapper.unmount()
  })
})
