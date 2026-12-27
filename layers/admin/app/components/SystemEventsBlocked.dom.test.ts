import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import type { AdminSchema, EventsQueueStatus } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { messageOf } from '../utils/display-text'
import SystemEvents from './SystemEvents.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const baseCapabilities: AdminSchema['capabilities'] = {
  eventsQueueStatus: { method: 'GET', path: '/admin/events/status' },
  eventsDead: { method: 'GET', path: '/admin/events/dead' },
  eventsRetryDead: { method: 'POST', path: '/admin/events/retry' },
  eventsRetryOne: { method: 'POST', path: '/admin/events/dead/:id/retry' },
}

const schemaWith = (abandon: boolean): AdminSchema => ({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: abandon
    ? { ...baseCapabilities, eventsAbandon: { method: 'POST', path: '/admin/events/:id/abandon' } }
    : baseCapabilities,
})

const blockedStatus: EventsQueueStatus = {
  pending: 1,
  running: 1,
  dead: 0,
  done24h: 4,
  oldestPendingAt: null,
  worker: {
    running: true,
    lastTickAt: Date.UTC(2026, 8, 19, 10, 0, 0),
    blocked: {
      id: 'row-1',
      event: 'page.saved',
      pipeline: 'rebuildIndexes',
      startedAt: Date.UTC(2026, 8, 19, 9, 30, 0),
    },
  },
  lanes: {
    media: {
      pending: 0,
      running: 1,
      oldestPendingAt: null,
      blocked: { id: 'row-2', event: 'media.uploaded', pipeline: '', startedAt: Date.UTC(2026, 8, 19, 9, 45, 0) },
    },
  },
}

const abandonedToast = en['events.abandoned'].replace('{list}', en['events.dead'])
const label = (event: string) => en['events.abandonRunFor'].replace('{event}', event)

describe('SystemEvents, abandoning a blocked run', () => {
  const unregisterAll: (() => void)[] = []
  const requests = { status: 0, foreground: 0, abandon: [] as string[] }
  const mounted: Array<{ unmount: () => void }> = []

  async function setup(
    abandon: boolean,
    answer: (event: { node: { res: { statusCode: number } } }, id: string) => unknown,
    status: () => EventsQueueStatus = () => blockedStatus,
  ) {
    requests.status = 0
    requests.foreground = 0
    requests.abandon = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schemaWith(abandon) }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/status', {
        method: 'GET',
        handler: (event) => {
          requests.status += 1
          if (event.node.req.headers['x-kestrel-background'] === undefined) requests.foreground += 1
          return status()
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: [] }) }))
    for (const id of ['row-1', 'row-2']) {
      unregisterAll.push(
        registerEndpoint(`/api/admin/events/${id}/abandon`, {
          method: 'POST',
          handler: (event) => {
            requests.abandon.push(id)
            return answer(event, id)
          },
        }),
      )
    }
    await useSchema().load()
    const wrapper = await mountSuspended(SystemEvents, { attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  const dialog = () => document.querySelector('.ui-dialog__content')
  const dialogButton = (text: string) => {
    const button = [...document.querySelectorAll('.ui-dialog__content button')].find(
      (candidate) => candidate.textContent?.trim() === text,
    )
    if (!(button instanceof HTMLButtonElement)) throw new Error(`the dialog has no button "${text}"`)
    return button
  }

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('offers the action on each blocked run only to a caller who holds the capability', async () => {
    const withRight = await setup(true, () => ({ abandoned: 1 }))
    expect(
      withRight.findAll('.events-blocked__actions button').map((button) => button.attributes('aria-label')),
    ).toEqual([label('page.saved'), label('media.uploaded')])
    expect(withRight.findAll('.events-blocked__actions button').map((button) => button.text())).toEqual([
      en['events.abandonRun'],
      en['events.abandonRun'],
    ])
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()

    const without = await setup(false, () => ({ abandoned: 1 }))
    expect(without.text()).toContain(en['events.blockedTitle'])
    expect(without.find('.events-blocked__actions').exists()).toBe(false)
    expect(without.findAll('button').some((button) => button.text() === en['events.abandonRun'])).toBe(false)
  })

  it('asks first, naming the event, the pipeline and where the event goes, and sends nothing when cancelled', async () => {
    const wrapper = await setup(true, () => ({ abandoned: 1 }))
    const trigger = wrapper.get(`button[aria-label="${label('page.saved')}"]`)
    if (trigger.element instanceof HTMLElement) trigger.element.focus()
    await trigger.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const text = dialog()?.textContent ?? ''
    expect(dialog()?.getAttribute('role')).toBe('dialog')
    expect(text).toContain('page.saved')
    expect(text).toContain('rebuildIndexes')
    expect(text).toContain(en['events.abandonEffect'].replace('{list}', en['events.dead']))
    expect([...(dialog()?.querySelectorAll('code') ?? [])].map((code) => code.textContent)).toEqual([
      'page.saved',
      'rebuildIndexes',
    ])
    expect(dialog()?.querySelectorAll('code wbr').length).toBeGreaterThan(2)
    expect(text).toContain(en['events.abandonStillRuns'])
    expect(text).toContain(en['events.abandonRetryLater'])

    dialogButton(en['common.cancel']).click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(requests.abandon).toEqual([])
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger.element))
  })

  it('names only the event for a run without a pipeline', async () => {
    const wrapper = await setup(true, () => ({ abandoned: 1 }))
    await wrapper.get(`button[aria-label="${label('media.uploaded')}"]`).trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['events.abandonConfirm'].replace('{event}', 'media.uploaded'))
  })

  it('gives the run up, toasts, reloads the lists and moves focus to the note that replaces the button', async () => {
    const wrapper = await setup(true, () => ({ abandoned: 1 }))
    await wrapper.get(`button[aria-label="${label('page.saved')}"]`).trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const before = requests.foreground
    const toastsBefore = useToast().items.filter((toast) => messageOf(toast.message) === abandonedToast).length

    const delays = spyOnTimer('setTimeout')
    dialogButton(en['events.abandonRun']).click()

    await vi.waitFor(() => expect(requests.abandon).toEqual(['row-1']))
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(useToast().items.filter((toast) => messageOf(toast.message) === abandonedToast)).toHaveLength(
      toastsBefore + 1,
    )
    await vi.waitFor(() => expect(requests.foreground).toBeGreaterThan(before))
    const notes = wrapper.findAll('.events-blocked__note')
    expect(notes).toHaveLength(1)
    expect(notes[0]?.text()).toBe(en['events.abandonedNote'].replace('{list}', en['events.dead']))
    expect(wrapper.findAll('.events-blocked__actions button').map((button) => button.attributes('aria-label'))).toEqual(
      [label('media.uploaded')],
    )
    await vi.waitFor(() => expect(document.activeElement).toBe(notes[0]?.element))
    expect(delays()).toContain(150)
  })

  it('shows a run that is no longer there as a warning with its own text, offers only to close, and reloads', async () => {
    const wrapper = await setup(true, (event) => {
      event.node.res.statusCode = 404
      return { error: 'events-queue: no pending or running event with that id', code: 'NOT_FOUND', retryable: false }
    })
    await wrapper.get(`button[aria-label="${label('page.saved')}"]`).trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const before = requests.foreground
    const toastsBefore = useToast().items.filter((toast) => messageOf(toast.message) === abandonedToast).length

    dialogButton(en['events.abandonRun']).click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--warning')).not.toBeNull())
    expect(dialog()?.querySelector('.ui-alert--error')).toBeNull()
    expect(dialog()?.querySelector('.ui-alert')?.textContent).toContain(en['events.abandonGone'])
    expect(dialog()?.querySelectorAll('.ui-dialog__stack > p')).toHaveLength(0)
    expect(
      [...document.querySelectorAll('.ui-dialog__footer button')].map((button) => button.textContent?.trim()),
    ).toEqual([en['common.close']])
    await vi.waitFor(() => expect(requests.foreground).toBeGreaterThan(before))
    expect(wrapper.get('.events-blocked__note').text()).toBe(en['events.abandonGoneNote'])
    expect(useToast().items.filter((toast) => messageOf(toast.message) === abandonedToast)).toHaveLength(toastsBefore)

    dialogButton(en['common.close']).click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('shows a server failure as an error with its error id, keeps the dialog open and the run listed', async () => {
    const wrapper = await setup(true, (event) => {
      event.node.res.statusCode = 500
      return { error: 'boom', code: 'INTERNAL', retryable: false, runId: 'a1b2c3d4e5f6' }
    })
    await wrapper.get(`button[aria-label="${label('page.saved')}"]`).trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    dialogButton(en['events.abandonRun']).click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--error')).not.toBeNull())
    const alert = dialog()?.querySelector('.ui-alert--error')
    expect(alert?.textContent).toContain(en['events.abandonFailed'])
    expect(alert?.querySelector('.ui-message-lines__part--id')?.textContent).toMatch(/[0-9a-f]{12}/)
    expect(
      [...document.querySelectorAll('.ui-dialog__footer button')].map((button) => button.textContent?.trim()),
    ).toEqual([en['common.cancel'], en['events.abandonRun']])
    expect(wrapper.find('.events-blocked__note').exists()).toBe(false)
  })

  it('locks the dialog and shows the busy state while the request runs', async () => {
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const wrapper = await setup(true, async () => {
      await held
      return { abandoned: 1 }
    })
    await wrapper.get(`button[aria-label="${label('page.saved')}"]`).trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    dialogButton(en['events.abandonRun']).click()

    await vi.waitFor(() => expect(requests.abandon).toEqual(['row-1']))
    expect(dialogButton(en['common.cancel']).disabled).toBe(true)
    expect(dialogButton(en['events.abandonRun']).classList.contains('ui-button--loading')).toBe(true)
    expect(document.querySelector('[data-test="dialog-close"]')?.hasAttribute('disabled')).toBe(true)
    dialogButton(en['events.abandonRun']).click()
    await flushPromises()
    expect(requests.abandon).toEqual(['row-1'])

    release()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })
})
