import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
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
      hasVerb: vi.fn(() => true),
      verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pages/p1/publish-status' })),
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
      hasVerb: vi.fn(() => false),
      verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/articles/p1/publish-status' })),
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

function entry(over: Partial<DeliveryEntry> = {}): DeliveryEntry {
  return {
    type: 'pages', docId: 'p1', locale: 'de', state: 'live', path: '/seite', error: null, publishedAt: 1,
    stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: null, ...over,
  }
}

describe('useEditFormDelivery: following a delivery the queue still owes', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function followed(answers: Array<DeliveryEntry | Error>, before: DeliveryEntry | null = entry()) {
    const api = vi.fn().mockImplementation(() => {
      const next = answers.shift()
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next === undefined ? [] : [next])
    })
    const testDeps = deps({ api })
    const form = useEditFormDelivery({ deps: testDeps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000, 2000], giveUpAfterMs: 20_000 })
    await form.loadDelivery()
    form.trackDelivery(before, true)
    return { ...form, api, toast: testDeps.toast }
  }

  it('shows the delivery as pending until the entry differs, polling with the given pauses', async () => {
    const { deliveryPending, api } = await followed([entry(), entry(), entry(), entry({ publishedAt: 2 })])
    expect(deliveryPending.value).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api).toHaveBeenCalledTimes(2)
    expect(deliveryPending.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api).toHaveBeenCalledTimes(4)
    expect(deliveryPending.value).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api).toHaveBeenCalledTimes(4)
  })

  it('is not pending when the lane has already run by the time the status is loaded', async () => {
    const { deliveryPending } = await followed([entry({ publishedAt: 2 })])
    expect(deliveryPending.value).toBe(false)
  })

  it('treats a first publish and an unpublish as a change of state', async () => {
    const first = await followed([entry({ state: 'draft', publishedAt: null }), entry({ state: 'live', publishedAt: 5 })], entry({ state: 'draft', publishedAt: null }))
    expect(first.deliveryPending.value).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.deliveryPending.value).toBe(false)
    const withdrawn = await followed([entry(), entry({ state: 'draft' })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(withdrawn.deliveryPending.value).toBe(false)
  })

  it('shows the error toast once when the lane ends in an error, and stops', async () => {
    const { deliveryPending, toast, api } = await followed([entry(), entry({ state: 'error', error: 'boom' })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryPending.value).toBe(false)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('editorStatus.delivery.failededitorStatus.delivery.retryDelivery', 10_000)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('gives up without a toast when nothing changes within the limit', async () => {
    const { deliveryPending, toast } = await followed(Array.from({ length: 40 }, () => entry()))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(deliveryPending.value).toBe(false)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('follows nothing for a delivery that is not queued, and a new save ends the earlier follow', async () => {
    const { trackDelivery, deliveryPending, api } = await followed([entry(), entry()])
    trackDelivery(entry(), false)
    expect(deliveryPending.value).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })
})
