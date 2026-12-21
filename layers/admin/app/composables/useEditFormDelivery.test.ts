import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { useEditFormDelivery } from './useEditFormDelivery'
import type { ActionDeps } from '../actions/types'

function deps(overrides: Partial<ActionDeps> = {}): ActionDeps {
  return {
    api: vi.fn(),
    t: (key: string) => key,
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities: {
      has: vi.fn(() => true),
      route: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasPipeline: vi.fn(() => true),
      pipelineRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasVerb: vi.fn(() => true),
      verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pages/p1/publish-status' })),
      maxLimit: vi.fn(() => undefined),
      verbMaxLimit: vi.fn(() => undefined),
    },
    ...overrides,
  }
}

describe('useEditFormDelivery', () => {
  it('does not fetch delivery status for a collection with no publish-status pipeline', async () => {
    const api = vi.fn()
    const capabilities: ActionDeps['capabilities'] = {
      has: vi.fn(() => true),
      route: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasPipeline: vi.fn(() => true),
      pipelineRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pipeline' })),
      hasVerb: vi.fn(() => false),
      verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/articles/p1/publish-status' })),
      maxLimit: vi.fn(() => undefined),
      verbMaxLimit: vi.fn(() => undefined),
    }
    const { loadDelivery, delivery } = useEditFormDelivery({ deps: deps({ api, capabilities }), collection: 'articles', id: 'p1' })

    await loadDelivery()

    expect(api).not.toHaveBeenCalled()
    expect(delivery.value).toBeNull()
  })

  it('does not fetch delivery status for a record that has not been saved yet', async () => {
    const api = vi.fn()
    const { loadDelivery } = useEditFormDelivery({ deps: deps({ api }), collection: 'pages', id: 'new' })

    await loadDelivery()

    expect(api).not.toHaveBeenCalled()
  })

  it('loads delivery entries for a stored, publish-status-capable record', async () => {
    const entries = [{ target: 'production', status: 'published' }]
    const api = vi.fn().mockResolvedValue(entries)
    const { loadDelivery, delivery, deliveryLoading } = useEditFormDelivery({
      deps: deps({ api }),
      collection: 'pages',
      id: 'p1',
    })

    const pending = loadDelivery()
    expect(deliveryLoading.value).toBe(true)
    await pending

    expect(delivery.value).toEqual(entries)
    expect(deliveryLoading.value).toBe(false)
  })

  it('clears delivery entries when the request fails', async () => {
    const api = vi.fn().mockRejectedValue(new Error('network error'))
    const { loadDelivery, delivery } = useEditFormDelivery({ deps: deps({ api }), collection: 'pages', id: 'p1' })

    await loadDelivery()

    expect(delivery.value).toBeNull()
  })
})

function entry(over: Partial<PublishStatusEntry> = {}): PublishStatusEntry {
  return {
    type: 'pages', docId: 'p1', locale: 'de', state: 'live', path: '/seite', error: null, publishedAt: 1,
    stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: null, updatedAt: 1, ...over,
  }
}

describe('useEditFormDelivery: following a delivery the queue still owes', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function followed(answers: Array<PublishStatusEntry | Error>, before: PublishStatusEntry | null = entry(), overduePollMs = 60_000) {
    const api = vi.fn().mockImplementation(() => {
      const next = answers.shift()
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next === undefined ? [] : [next])
    })
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const testDeps = deps({ api, toast })
    const form = useEditFormDelivery({ deps: testDeps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000, 2000], giveUpAfterMs: 20_000, overduePollMs })
    await form.loadDelivery()
    form.trackDelivery(before, true)
    return { ...form, api, toast }
  }

  it('shows the delivery as pending until the entry differs, polling with the given pauses', async () => {
    const { deliveryWait, api } = await followed([entry(), entry(), entry(), entry({ publishedAt: 2 })])
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(api).toHaveBeenCalledTimes(2)
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api).toHaveBeenCalledTimes(4)
    expect(deliveryWait.value).toBeNull()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api).toHaveBeenCalledTimes(4)
  })

  it('is not pending when the lane has already run by the time the status is loaded', async () => {
    const { deliveryWait } = await followed([entry({ publishedAt: 2 })])
    expect(deliveryWait.value).toBeNull()
  })

  it('treats a first publish and an unpublish as a change of state', async () => {
    const first = await followed([entry({ state: 'draft', publishedAt: null }), entry({ state: 'live', publishedAt: 5 })], entry({ state: 'draft', publishedAt: null }))
    expect(first.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.deliveryWait.value).toBeNull()
    const withdrawn = await followed([entry(), entry({ state: 'draft' })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(withdrawn.deliveryWait.value).toBeNull()
  })

  it('shows the error toast once when the lane ends in an error, and stops', async () => {
    const { deliveryWait, toast, api } = await followed([entry(), entry({ state: 'error', error: 'boom' })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('editorStatus.delivery.failededitorStatus.delivery.retryDelivery', 10_000)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('stays amber once nothing changed within the limit, with one info toast that names the Events tab, and slows to one check a minute', async () => {
    const { deliveryWait, toast, api } = await followed(Array.from({ length: 40 }, () => entry()))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(deliveryWait.value).toBe('overdue')
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith('editorStatus.delivery.overdue', 10_000)
    const calls = api.mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api.mock.calls.length - calls).toBe(1)
    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(deliveryWait.value).toBe('overdue')
  })

  it('keeps checking every minute once overdue, and ends the wait when the entry changes', async () => {
    const answers = [...Array.from({ length: 16 }, () => entry()), entry({ publishedAt: 3 })]
    const { deliveryWait, api, toast } = await followed(answers, entry(), 60_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(deliveryWait.value).toBe('overdue')
    const calls = api.mock.calls.length
    await vi.advanceTimersByTimeAsync(40_000)
    expect(api).toHaveBeenCalledTimes(calls)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.mock.calls.length).toBeGreaterThan(calls)
    for (let minute = 0; minute < 8 && deliveryWait.value !== null; minute++) await vi.advanceTimersByTimeAsync(60_000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('ends in the error toast when a page that was already in error fails again, with a new message or only a new update time', async () => {
    const failing = entry({ state: 'error', error: 'boom' })
    const again = await followed([failing, entry({ ...failing, error: 'other' })], failing)
    expect(again.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(again.deliveryWait.value).toBeNull()
    expect(again.toast.error).toHaveBeenCalledTimes(1)
    const sameMessage = await followed([failing, entry({ ...failing, updatedAt: 9 })], failing)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sameMessage.deliveryWait.value).toBeNull()
    expect(sameMessage.toast.error).toHaveBeenCalledTimes(1)
  })

  it('drops an answer that arrives after a newer request was made', async () => {
    const answers: Array<(value: unknown) => void> = []
    const api = vi.fn().mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    const testDeps = deps({ api })
    const form = useEditFormDelivery({ deps: testDeps, collection: 'pages', id: 'p1', locale: () => 'de' })
    const older = form.loadDelivery()
    const newer = form.loadDelivery()
    answers[1]?.([entry({ publishedAt: 2 })])
    await newer
    answers[0]?.([entry({ publishedAt: 1 })])
    await older
    expect(form.deliveryEntry()?.publishedAt).toBe(2)
    expect(form.deliveryLoading.value).toBe(false)
  })

  it('takes the announcing toast down before the result shows, and at once when the lane had run already', async () => {
    const { trackDelivery, noteDeliveryToast, toast } = await followed([entry(), entry({ state: 'error', error: 'boom' })])
    const dismiss = toast.dismiss
    noteDeliveryToast(7)
    await vi.advanceTimersByTimeAsync(1000)
    expect(dismiss).toHaveBeenCalledWith(7)
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(toast.error.mock.invocationCallOrder[0] ?? 0)
    trackDelivery(entry({ publishedAt: 0 }), true)
    noteDeliveryToast(8)
    expect(dismiss).toHaveBeenLastCalledWith(8)
  })

  it('follows nothing for a delivery that is not queued, and a new save ends the earlier follow', async () => {
    const { trackDelivery, deliveryWait, api } = await followed([entry(), entry()])
    trackDelivery(entry(), false)
    expect(deliveryWait.value).toBeNull()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })
})
