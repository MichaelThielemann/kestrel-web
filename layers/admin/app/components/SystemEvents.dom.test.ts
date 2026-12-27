import { flushPromises } from '@vue/test-utils'
import { clearNuxtState } from '#app'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import type { AdminSchema, DeadEvent, EventsQueueStatus } from '#kestrel-admin/types/api'
import { useSystemAttention } from '../composables/useSystemAttention'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { messageOf, technicalOf } from '../utils/display-text'
import SystemEvents from './SystemEvents.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const broken = vi.hoisted(() => ({ on: false }))

vi.mock('#kestrel-admin/actions/system', async (importOriginal) => {
  const original = await importOriginal<typeof import('#kestrel-admin/actions/system')>()
  const { defineAction } = await import('#kestrel-core/app/utils/actions')
  const throwing = (name: string) =>
    defineAction<unknown, unknown>({
      name,
      steps: [
        {
          name: 'api.request',
          run: () => {
            throw new Error('a step that breaks')
          },
        },
      ],
    })
  return {
    ...original,
    get eventsRetryAll() {
      return broken.on ? throwing('eventsRetryAll') : original.eventsRetryAll
    },
    get eventsRetryOne() {
      return broken.on ? throwing('eventsRetryOne') : original.eventsRetryOne
    },
  }
})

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
  {
    id: 'evt-1',
    name: 'user.deleted',
    pipeline: 'anonymizeAuditUser',
    runId: 'run-1',
    attempts: 5,
    error: 'boom',
    reason: 'failed',
    createdAt: 0,
    availableAt: 0,
  },
]

describe('SystemEvents', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
    vi.useRealTimers()
    broken.on = false
  })

  it('reports an unexpected error of a retry, of one event in a toast that names the retry and of all of them inside the confirmation', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    broken.on = true
    const toasts = useToast().items
    const unexpectedToasts = () =>
      toasts.filter((toast) => messageOf(toast.message) === `${en['events.retryFailed']} ${en['toast.unexpected']}`)
        .length
    const before = unexpectedToasts()

    await wrapper.get(`button[aria-label="${en['events.retryOne']}"]`).trigger('click')
    await vi.waitFor(() => expect(unexpectedToasts()).toBe(before + 1))
    const shown = toasts.at(-1)
    expect(technicalOf(shown?.message ?? '')[0]?.errorId).toMatch(/^[0-9a-f]{12}$/)
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(technicalOf(shown?.message ?? '')[0]?.errorId ?? 'none'),
      expect.any(Error),
    )

    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.retryAll'])
      ?.trigger('click')
    const confirm = await vi.waitFor(() => {
      const button = [...document.querySelectorAll('.ui-dialog__content button')].find(
        (candidate) => candidate.textContent?.trim() === en['events.retryAllAction_one'],
      )
      if (!(button instanceof HTMLButtonElement)) throw new Error('the confirmation button is not open yet')
      return button
    })
    confirm.click()
    const alert = await vi.waitFor(() => {
      const shownAlert = document.querySelector('.ui-dialog__content .ui-alert--error')
      if (!shownAlert) throw new Error('the confirmation shows no failure yet')
      return shownAlert
    })
    expect(alert.textContent).toContain(`${en['events.retryFailed']} ${en['toast.unexpected']}`)
    expect(alert.querySelector('.ui-message-lines__part--id')).not.toBeNull()
    expect(unexpectedToasts()).toBe(before + 1)
    errorSpy.mockRestore()
    wrapper.unmount()
  })

  it('shows no blocked run while none is blocked, and names each blocked run of the main loop and of a lane', async () => {
    const answers = { current: status }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => answers.current }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    expect(wrapper.text()).not.toContain(en['events.blockedTitle'])

    answers.current = {
      ...status,
      worker: {
        ...status.worker,
        blocked: {
          id: 'e1',
          event: 'page.saved',
          pipeline: 'rebuildIndexes',
          startedAt: Date.UTC(2026, 8, 19, 9, 30, 0),
        },
      },
      lanes: {
        media: {
          pending: 2,
          running: 1,
          oldestPendingAt: null,
          blocked: { id: 'e2', event: 'media.uploaded', pipeline: '', startedAt: Date.UTC(2026, 8, 19, 9, 45, 0) },
        },
      },
    }
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.refresh'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['events.blockedTitle']))
    const rows = wrapper.findAll('.events-blocked__run').map((row) => row.text())
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain(en['events.blockedMain'])
    expect(rows[0]).toContain('page.saved in rebuildIndexes, running since')
    expect(rows[1]).toContain('Queue “media”')
    expect(rows[1]).toContain('media.uploaded, running since')
    expect(wrapper.findAll('.events-blocked__name').map((name) => name.text())).toEqual([
      'page.saved',
      'rebuildIndexes',
      'media.uploaded',
    ])
    expect(wrapper.text()).toContain('2 blocked')
    expect(wrapper.get('.ui-alert--warning').attributes('role')).toBe('alert')
    wrapper.unmount()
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

  it('lets the identifiers of a dead-letter row break between their words', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)

    const [name, pipeline] = wrapper.findAll('tbody td.ui-table__cell--code')
    expect(name?.findAll('wbr').length).toBeGreaterThan(0)
    expect(pipeline?.findAll('wbr').length).toBeGreaterThan(0)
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
    const splitSchema: AdminSchema = {
      ...schema,
      capabilities: { eventsQueueStatus: { method: 'GET', path: '/admin/events/status' } },
    }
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
    const withDelivery: AdminSchema = {
      ...schema,
      capabilities: { ...schema.capabilities, eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withDelivery }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => ({ ...status, dead: queue.dead }) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/dead', {
        method: 'GET',
        handler: () => ({ items: queue.dead > 0 ? dead : [] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: () => ({ dead: queue.dead, scope: 'store', since: null, lastDeadAt: null }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/retry', {
        method: 'POST',
        handler: () => {
          queue.dead = 0
          return { retried: 2 }
        },
      }),
    )
    await useSchema().load()
    const rail = useSystemAttention()
    await rail.refresh('events')
    expect(rail.answer('events')?.dead).toBe(2)

    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    const retryAll = wrapper.findAll('button').find((button) => button.text() === en['events.retryAll'])
    await retryAll?.trigger('click')
    const confirm = await vi.waitFor(() => {
      const button = [...document.querySelectorAll('.ui-dialog__content button')].find(
        (candidate) => candidate.textContent?.trim() === en['events.retryAllAction_one'],
      )
      if (!(button instanceof HTMLButtonElement)) throw new Error('the confirmation button is not open yet')
      return button
    })
    confirm.click()
    await vi.waitFor(() => expect(rail.answer('events')?.dead).toBe(0))
    await flushPromises()
    wrapper.unmount()
  })

  async function mountRetrying() {
    const reads = { foreground: 0, retried: false }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => {
          if (event.node.req.headers['x-kestrel-background'] === undefined) reads.foreground++
          return status
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/dead', {
        method: 'GET',
        handler: () => ({ items: reads.retried ? [] : dead }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/retry', {
        method: 'POST',
        handler: () => {
          reads.retried = true
          return { retried: 1, skipped: 0 }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/dead/evt-1/retry', {
        method: 'POST',
        handler: () => {
          reads.retried = true
          return { retried: 1 }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    return { wrapper, reads }
  }

  it('reads the queue again at once after retrying one event', async () => {
    const { wrapper, reads } = await mountRetrying()
    const before = reads.foreground
    await wrapper.get(`button[aria-label="${en['events.retryOne']}"]`).trigger('click')

    await vi.waitFor(() => expect(reads.foreground).toBeGreaterThan(before), { timeout: 2000 })
    await vi.waitFor(() => expect(wrapper.text()).not.toContain('user.deleted'))
    wrapper.unmount()
  })

  it.each([
    ['names how many deliveries it retries', 2, 'Retry 2 deliveries'],
    ['says only the verb for one delivery', 1, 'Retry'],
  ])('%s on the confirming button, under a title that is not said twice', async (_case, count, label) => {
    const items = Array.from({ length: count }, (_, i) => ({ ...dead[0]!, id: `evt-${i}` }))
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items }) }))
    await useSchema().load()
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.retryAll'])
      ?.trigger('click')

    await vi.waitFor(() =>
      expect([...document.querySelectorAll('.ui-dialog__footer button')].at(-1)?.textContent?.trim()).toBe(label),
    )
    expect(document.querySelector('.ui-dialog__content p')).toBeNull()
    wrapper.unmount()
  })

  it('reads the queue again at once after retrying every dead event', async () => {
    const { wrapper, reads } = await mountRetrying()
    const before = reads.foreground
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.retryAll'])
      ?.trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].at(-1)
    confirm?.click()

    await vi.waitFor(() => expect(reads.foreground).toBeGreaterThan(before), { timeout: 2000 })
    await vi.waitFor(() => expect(wrapper.text()).not.toContain('user.deleted'))
    wrapper.unmount()
  })

  it('names the event in the notice a refused retry leaves and clears it when the view is refreshed', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/dead/evt-1/retry', {
        method: 'POST',
        handler: (event) => {
          event.node.res.statusCode = 409
          return { error: 'still going', code: 'RUN_ALIVE', retryable: false, details: { reason: 'run-alive' } }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })

    await wrapper.get(`button[aria-label="${en['events.retryOne']}"]`).trigger('click')
    const notice = await vi.waitFor(() => {
      const shown = wrapper.find('.ui-alert--warning')
      if (!shown.exists()) throw new Error('the refusal is not shown yet')
      return shown
    })
    expect(notice.text()).toBe(
      `The abandoned run of \u201cuser.deleted\u201d is still going.Fix: ${en['events.retryRunAlive.fix']}`,
    )

    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['events.refresh'])
      ?.trigger('click')
    await settle()
    expect(wrapper.find('.ui-alert--warning').exists()).toBe(false)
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
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          return calls.status === 1 ? status : failing(event)
        },
      }),
    )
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
    const mark = (name: string, value: string | string[] | undefined) =>
      marks.push(`${name}:${Array.isArray(value) ? value[0] : (value ?? '-')}`)
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => {
          mark('status', event.node.req.headers['x-kestrel-background'])
          return status
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events/dead', {
        method: 'GET',
        handler: (event) => {
          mark('dead', event.node.req.headers['x-kestrel-background'])
          return { items: dead }
        },
      }),
    )
    await useSchema().load()

    const delays = spyOnTimer('setInterval')
    const wrapper = await mountSuspended(SystemEvents)
    expect(delays()).toContain(5000)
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
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          return calls.status === 2 ? failing(event) : status
        },
      }),
    )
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

  it('offers a retry in the error region that loads the queue again and puts focus on the view', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const answering = { on: false }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => (answering.on ? status : failing(event)),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: dead }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    expect(wrapper.find('.ui-alert--error').exists()).toBe(true)
    const retry = wrapper.get('.ui-alert__actions [data-test="events-retry"]')
    expect(retry.text()).toBe(en['common.retry'])
    answering.on = true
    await retry.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    expect(wrapper.text()).toContain(en['events.pending'])
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.ui-panel__title').element))
    expect(wrapper.get('.ui-live-status').text()).toBe(en['common.reloaded'])
    wrapper.unmount()
  })

  it('says the queue is not available for a NOT_FOUND answer, without an error region', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', { method: 'GET', handler: (event) => failing(event, 'NOT_FOUND') }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: [] }) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemEvents)
    expect(wrapper.text()).toContain(en['events.notAvailable'])
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    wrapper.unmount()
  })
})
