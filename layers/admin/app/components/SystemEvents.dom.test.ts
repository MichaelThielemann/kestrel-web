import { flushPromises } from '@vue/test-utils'
import { clearNuxtState } from '#app'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import type { AdminSchema, DeadEvent, EventsQueueStatus } from '#kestrel-admin/types/api'
import { useDeadLetterCount } from '../composables/useDeadLetterCount'
import { useSchema } from '../composables/useSchema'
import SystemEvents from './SystemEvents.vue'

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 50))
  await flushPromises()
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    eventsQueueStatus: { method: 'GET', path: '/admin/events/status' },
    eventsDead: { method: 'GET', path: '/admin/events/dead' },
    eventsRetryDead: { method: 'POST', path: '/admin/events/retry' },
    eventsRetryOne: { method: 'POST', path: '/admin/events/dead/:id/retry' },
  },
}

const status: EventsQueueStatus = {
  pending: 1,
  running: 0,
  dead: 1,
  done24h: 4,
  oldestPendingAt: Date.UTC(2026, 8, 19, 9, 0, 0),
  worker: { running: true, lastTickAt: Date.UTC(2026, 8, 19, 10, 0, 0), blocked: null },
  lanes: {},
}

const dead: DeadEvent[] = [
  { id: 'evt-1', name: 'user.deleted', pipeline: 'anonymizeAuditUser', runId: 'run-1', attempts: 5, error: 'boom', createdAt: 0, availableAt: 0 },
]

describe('SystemEvents', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    clearNuxtState('kestrel-admin-dead-letter-count')
    vi.useRealTimers()
  })

  it('names the pipeline and the run each dead-letter row belongs to', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)

    const row = wrapper.get('tbody tr')
    expect(row.text()).toContain('user.deleted')
    expect(row.text()).toContain('anonymizeAuditUser')
    expect(row.text()).toContain('run-1')
    wrapper.unmount()
  })

  it('shows the worker state and the failed count as pills in the heads of their panels, with the retry as primary action', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)

    const heads = wrapper.findAll('.ui-panel__head')
    expect(heads.map((head) => head.get('h2').text())).toEqual([en['events.queueTitle'], en['events.dead']])
    expect(heads[0]?.get('.ui-badge').text()).toBe(en['events.pillRunning'])
    expect(heads[1]?.get('.ui-badge').text()).toBe('1 failed')
    expect(heads[1]?.get('button.ui-button--primary').text()).toBe(en['events.retryAll'])
    wrapper.unmount()
  })

  it('shows the queue status without an error when the caller lacks eventsDead', async () => {
    const splitSchema: AdminSchema = { ...schema, capabilities: { eventsQueueStatus: { method: 'GET', path: '/admin/events/status' } } }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => splitSchema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)

    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    expect(wrapper.text()).toContain(String(status.pending))
    expect(wrapper.find('.ui-table-scroll').exists()).toBe(false)
    wrapper.unmount()
  })

  it('lowers the rail count right after retrying every dead event, without waiting for the next poll', async () => {
    const queue = { dead: 2 }
    const withDelivery: AdminSchema = { ...schema, capabilities: { ...schema.capabilities, eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } } }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withDelivery }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => ({ ...status, dead: queue.dead }) }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: queue.dead > 0 ? dead : [] }) }))
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => ({ dead: queue.dead, scope: 'store', since: null, lastDeadAt: null }) }))
    unregisterAll.push(registerEndpoint('/api/admin/events/retry', { method: 'POST', handler: () => { queue.dead = 0; return { retried: 2 } } }))
    await useSchema().load()
    const rail = useDeadLetterCount({ poll: false })
    await rail.refresh()
    expect(rail.count.value).toBe(2)

    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    const retryAll = wrapper.findAll('button').find((button) => button.text() === en['events.retryAll'])
    await retryAll?.trigger('click')
    const confirm = await vi.waitFor(() => {
      const button = [...document.querySelectorAll('.ui-dialog__content button')].find((candidate) => candidate.textContent?.trim() === en['events.retryAll'])
      if (!(button instanceof HTMLButtonElement)) throw new Error('the confirmation button is not open yet')
      return button
    })
    confirm.click()
    await vi.waitFor(() => expect(rail.count.value).toBe(0))
    await flushPromises()
    wrapper.unmount()
  })

  function failing(event: { node: { res: { statusCode: number } } }, code = 'INTERNAL') {
    event.node.res.statusCode = code === 'NOT_FOUND' ? 404 : 500
    return { error: 'boom', code, retryable: false }
  }

  it('keeps the same error region across polls while a failure persists and never shows the stale counts in between', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const calls = { status: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', {
      method: 'GET',
      handler: (event) => {
        calls.status += 1
        return calls.status === 1 ? status : failing(event)
      },
    }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)
    expect(wrapper.text()).toContain(en['events.pending'])
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    const firstAlert = wrapper.get('[role="alert"]').element
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(calls.status).toBeGreaterThanOrEqual(3))
    await settle()
    expect(wrapper.get('[role="alert"]').element).toBe(firstAlert)
    expect(wrapper.text()).not.toContain(en['events.pending'])
    wrapper.unmount()
  })

  it('polls the status and the dead events as background requests after an ordinary first load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const marks: string[] = []
    const mark = (name: string, value: string | string[] | undefined) => marks.push(`${name}:${Array.isArray(value) ? value[0] : (value ?? '-')}`)
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: (event) => { mark('status', event.node.req.headers['x-kestrel-background']); return status } }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: (event) => { mark('dead', event.node.req.headers['x-kestrel-background']); return { items: dead } } }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(marks).toHaveLength(4))
    expect(marks.slice(0, 2).sort()).toEqual(['dead:-', 'status:-'])
    expect(marks.slice(2).sort()).toEqual(['dead:1', 'status:1'])
    wrapper.unmount()
  })

  it('removes the error region once a poll succeeds again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const calls = { status: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', {
      method: 'GET',
      handler: (event) => {
        calls.status += 1
        return calls.status === 2 ? failing(event) : status
      },
    }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    await vi.advanceTimersByTimeAsync(5000)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    expect(wrapper.text()).toContain(en['events.pending'])
    wrapper.unmount()
  })

  it('says the queue is not available for a NOT_FOUND answer, without an error region', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: (event) => failing(event, 'NOT_FOUND') }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: [] }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)
    expect(wrapper.text()).toContain(en['events.notAvailable'])
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    wrapper.unmount()
  })
})
