import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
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
    const { loadDelivery, delivery } = useEditFormDelivery({
      deps: deps({ api, capabilities }),
      collection: 'articles',
      id: 'p1',
    })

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

  it('keeps the last known entries when a reload fails, and tells that the last read failed', async () => {
    const entries = [entry()]
    const api = vi
      .fn()
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(entries)
      .mockRejectedValueOnce(new Error('network error'))
    const { loadDelivery, delivery, deliveryLoading, deliveryFailure } = useEditFormDelivery({
      deps: deps({ api }),
      collection: 'pages',
      id: 'p1',
    })

    expect(deliveryFailure.value).toBeNull()
    await loadDelivery()
    expect(delivery.value).toBeNull()
    expect(deliveryFailure.value?.message).toBe('network error')
    expect(deliveryLoading.value).toBe(false)

    await loadDelivery()
    expect(deliveryFailure.value).toBeNull()
    await loadDelivery()
    expect(delivery.value).toEqual(entries)
    expect(deliveryFailure.value).not.toBeNull()
    expect(deliveryLoading.value).toBe(false)
  })
})

describe('useEditFormDelivery: a status that could not be read', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const refused = (status: number) => new ApiError(status, 'refused', '')

  const filled: ActionDeps['t'] = (key, params) => [key, ...Object.values(params ?? {})].join(' ')

  function form(api: ActionDeps['api'], toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }) {
    return useEditFormDelivery({
      deps: deps({ api, toast, t: filled }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000, 2000],
      giveUpAfterMs: 20_000,
    })
  }

  const asked = (api: ReturnType<typeof vi.fn>) =>
    api.mock.calls.map((call: unknown[]) => boundaryCast<{ background?: boolean }>(call[1], 'json').background)

  it('asks again in the background, slower each time and then once a minute, until it is answered', async () => {
    const api = vi.fn().mockRejectedValue(refused(500))
    const { loadDelivery, delivery, deliveryFailure } = form(api)
    await loadDelivery()
    expect(asked(api)).toEqual([false])

    await vi.advanceTimersByTimeAsync(999)
    expect(api).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(api).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(59_999)
    expect(api).toHaveBeenCalledTimes(3)
    api.mockResolvedValue([entry()])
    await vi.advanceTimersByTimeAsync(1)
    expect(asked(api)).toEqual([false, true, true, true])
    expect(delivery.value).toEqual([entry()])
    expect(deliveryFailure.value).toBeNull()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(4)
  })

  it('waits as long as the answer asks for', async () => {
    const api = vi
      .fn()
      .mockRejectedValue(new ApiError(503, 'busy', '', true, undefined, undefined, { retryAfterSeconds: 30 }))
    const { loadDelivery } = form(api)
    await loadDelivery()

    await vi.advanceTimersByTimeAsync(29_999)
    expect(api).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it.each([401, 403])('does not ask again by itself after an answer of status %i', async (status) => {
    const api = vi.fn().mockRejectedValue(refused(status))
    const { loadDelivery } = form(api)
    await loadDelivery()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('asks at once, as a request of the person, when asked to check again', async () => {
    const api = vi.fn().mockRejectedValueOnce(refused(500)).mockResolvedValue([entry()])
    const { loadDelivery, recheckDelivery, deliveryFailure, deliveryLoading } = form(api)
    await loadDelivery()

    const pending = recheckDelivery()
    expect(deliveryLoading.value).toBe(true)
    await pending

    expect(asked(api)).toEqual([false, false])
    expect(deliveryFailure.value).toBeNull()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  const warned = () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warningWithAction: vi.fn() })

  it('warns that the saved page could not be checked, with a retry, once following gives up', async () => {
    const toast = warned()
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockRejectedValue(refused(500))
    const { loadDelivery, trackDelivery, deliveryWait } = form(api, toast)
    await loadDelivery()
    trackDelivery(5, true)

    await vi.advanceTimersByTimeAsync(25_000)

    expect(deliveryWait.value).toBe('overdue')
    expect(toast.info).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warningWithAction).toHaveBeenCalledOnce()
    const [said, action] = boundaryCast<[{ message: string }, { label: string; run: () => void }]>(
      toast.warningWithAction.mock.calls[0],
      'json',
    )
    expect(said.message).toMatch(/editorStatus\.delivery\.unread\.saved/)
    expect(said).toHaveProperty('fix')
    expect(action.label).toBe('common.retry')

    const calls = api.mock.calls.length
    action.run()
    expect(api).toHaveBeenCalledTimes(calls + 1)
  })

  it.each([401, 403])('stops following a save once an answer is status %i', async (status) => {
    const toast = warned()
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockRejectedValue(refused(status))
    const { loadDelivery, trackDelivery, deliveryWait, deliveryFailure } = form(api, toast)
    await loadDelivery()
    trackDelivery(5, true)

    await vi.advanceTimersByTimeAsync(600_000)

    expect(api).toHaveBeenCalledTimes(2)
    expect(deliveryWait.value).toBeNull()
    expect(deliveryFailure.value?.status).toBe(status)
  })

  it.each([401, 403])('follows nothing and keeps the confirmation when the first read is status %i', async (status) => {
    const toast = { ...warned(), dismiss: vi.fn() }
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockRejectedValue(refused(status))
    const { loadDelivery, trackDelivery, noteDeliveryToast, deliveryWait } = form(api, toast)
    await loadDelivery()
    await loadDelivery()
    trackDelivery(5, true)
    noteDeliveryToast(7)

    await vi.advanceTimersByTimeAsync(600_000)

    expect(api).toHaveBeenCalledTimes(2)
    expect(deliveryWait.value).toBeNull()
    expect(toast.dismiss).not.toHaveBeenCalled()
  })

  it('follows a save no faster than the answer asks for', async () => {
    const busy = new ApiError(503, 'busy', '', true, undefined, undefined, { retryAfterSeconds: 30 })
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockRejectedValue(busy)
    const { loadDelivery, trackDelivery } = form(api, warned())
    await loadDelivery()
    trackDelivery(5, true)

    await vi.advanceTimersByTimeAsync(1000)
    expect(api).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(api).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(api).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(90_000)
    expect(api.mock.calls.length).toBeLessThanOrEqual(6)
  })

  it('stops waiting at once when a retry finds the overdue page delivered', async () => {
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockRejectedValue(refused(500))
    const { loadDelivery, trackDelivery, recheckDelivery, deliveryWait } = form(api, warned())
    await loadDelivery()
    trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(deliveryWait.value).toBe('overdue')

    api.mockResolvedValue([entry({ publishedAt: 6, updatedAt: 6, sourceUpdatedAt: 6 })])
    await recheckDelivery()

    expect(deliveryWait.value).toBeNull()
  })
})

function entry(over: Partial<PublishStatusEntry> = {}): PublishStatusEntry {
  return {
    type: 'pages',
    docId: 'p1',
    locale: 'de',
    state: 'live',
    path: '/seite',
    error: null,
    publishedAt: 1,
    stale: false,
    staleSince: null,
    staleFailed: false,
    staleError: null,
    dependencies: null,
    withheld: null,
    updatedAt: 1,
    sourceUpdatedAt: 1,
    ...over,
  }
}

describe('useEditFormDelivery: following a delivery the queue still owes', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const SAVED_AT = 5

  async function followed(
    answers: Array<PublishStatusEntry | Error>,
    savedAt: number | null = SAVED_AT,
    overduePollMs = 60_000,
    before: PublishStatusEntry | Error | null = entry(),
  ) {
    const answered = (next: PublishStatusEntry | Error | null | undefined) =>
      next instanceof Error ? Promise.reject(next) : Promise.resolve(next === undefined || next === null ? [] : [next])
    const api = vi
      .fn()
      .mockImplementationOnce(() => answered(before))
      .mockImplementation(() => answered(answers.shift()))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const testDeps = deps({ api, toast })
    const form = useEditFormDelivery({
      deps: testDeps,
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000, 2000],
      giveUpAfterMs: 20_000,
      overduePollMs,
    })
    await form.snapshotDelivery()
    api.mockClear()
    await form.loadDelivery()
    form.trackDelivery(savedAt, true)
    return { ...form, api, toast }
  }

  it('shows the delivery as pending until the entry is written after the save, polling with the given pauses', async () => {
    const { deliveryWait, api } = await followed([
      entry(),
      entry(),
      entry(),
      entry({ publishedAt: 6, updatedAt: 6, sourceUpdatedAt: 6 }),
    ])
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

  it('polls after 1, 2, 4, 8 and then every 15 seconds, gives up after two minutes and then asks once a minute', async () => {
    const api = vi.fn().mockResolvedValue([entry()])
    const form = useEditFormDelivery({
      deps: deps({ api, toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
    })
    await form.loadDelivery()
    api.mockClear()
    form.trackDelivery(SAVED_AT, true)
    let calls = 0
    for (const pause of [1000, 2000, 4000, 8000, 15_000, 15_000]) {
      await vi.advanceTimersByTimeAsync(pause - 1)
      expect(api).toHaveBeenCalledTimes(calls)
      await vi.advanceTimersByTimeAsync(1)
      expect(api).toHaveBeenCalledTimes(++calls)
    }
    await vi.advanceTimersByTimeAsync(74_999)
    expect(form.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    expect(form.deliveryWait.value).toBe('overdue')
    const before = api.mock.calls.length
    await vi.advanceTimersByTimeAsync(59_999)
    expect(api.mock.calls.length).toBe(before)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.mock.calls.length).toBe(before + 1)
  })

  it('is not pending when the lane has already run by the time the status is loaded', async () => {
    const { deliveryWait } = await followed([entry({ publishedAt: 5, updatedAt: 5, sourceUpdatedAt: 5 })])
    expect(deliveryWait.value).toBeNull()
  })

  it('keeps waiting while the entry only shows a delivery that ran before the save, such as one started elsewhere meanwhile', async () => {
    const { deliveryWait, toast } = await followed([
      entry({ state: 'live', publishedAt: 3, updatedAt: 3 }),
      entry({ state: 'live', publishedAt: 4, updatedAt: 4 }),
      entry({ state: 'draft', updatedAt: 7 }),
    ])
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(2000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('counts no entry as written after a save whose updatedAt is unknown, and says the delivery is overdue in the end', async () => {
    const { deliveryWait } = await followed(
      Array.from({ length: 20 }, () => entry({ publishedAt: 99, updatedAt: 99 })),
      null,
    )
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(3000)
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(deliveryWait.value).toBe('overdue')
  })

  it('waits for a page that was never rendered until its entry appears', async () => {
    const { deliveryWait } = await followed([
      Error('missing'),
      entry({ state: 'live', publishedAt: 6, updatedAt: 6, sourceUpdatedAt: 6 }),
    ])
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
  })

  it('treats a first publish and an unpublish as written by the save', async () => {
    const first = await followed(
      [
        entry({ state: 'draft', publishedAt: null }),
        entry({ state: 'live', publishedAt: 6, updatedAt: 6, sourceUpdatedAt: 6 }),
      ],
      SAVED_AT,
      60_000,
      entry({ state: 'draft', publishedAt: null }),
    )
    expect(first.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.deliveryWait.value).toBeNull()
    const withdrawn = await followed([entry(), entry({ state: 'draft', updatedAt: 6 })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(withdrawn.deliveryWait.value).toBeNull()
  })

  it('shows the error toast once when the lane ends in an error, and stops', async () => {
    const { deliveryWait, toast, api } = await followed([
      entry(),
      entry({ state: 'error', error: 'boom', updatedAt: 6 }),
    ])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('editorStatus.live.error editorStatus.live.keepsPrevious', 10_000)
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

  it('keeps checking every minute once overdue, and ends the wait when the entry is written', async () => {
    const answers = [
      ...Array.from({ length: 16 }, () => entry()),
      entry({ publishedAt: 9, updatedAt: 9, sourceUpdatedAt: 9 }),
    ]
    const { deliveryWait, api, toast } = await followed(answers, SAVED_AT, 60_000)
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

  it('ends in the error toast when a page that was already in error fails again after the save', async () => {
    const failing = entry({ state: 'error', error: 'boom' })
    const again = await followed([failing, entry({ ...failing, updatedAt: 6 })], SAVED_AT, 60_000, failing)
    expect(again.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(again.deliveryWait.value).toBeNull()
    expect(again.toast.error).toHaveBeenCalledTimes(1)
  })

  it('takes a version at least as new as the saved one as rendered, even when a later save has replaced it', async () => {
    const { deliveryWait, toast } = await followed([entry(), entry({ updatedAt: 9, sourceUpdatedAt: 8 })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['is marked for another render', { updatedAt: 6, sourceUpdatedAt: 6, stale: true }],
    ['shows an older version written just now', { updatedAt: 6, sourceUpdatedAt: 4 }],
    ['does not say which version it shows', { updatedAt: 6, sourceUpdatedAt: null }],
    [
      'still waits for the render of a correction saved after a failure',
      { updatedAt: 1, staleFailed: true, stale: true },
    ],
  ])('keeps waiting while the entry %s', async (_case, over) => {
    const { deliveryWait, toast } = await followed([entry(over), entry(over)])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBe('pending')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    [
      'names the previous address static delivery keeps',
      true,
      null,
      'editorStatus.live.error editorStatus.live.keepsPreviousAt',
    ],
    [
      'leaves the previous address out when a redirect rule covers it',
      true,
      { from: '/a', to: '/team', status: 301, row: 1 },
      'editorStatus.live.error',
    ],
    ['leaves the previous address out where a move redirects it at once', false, null, 'editorStatus.live.error'],
  ])('%s once a moved page fails to render', async (_case, keeps, rule, text) => {
    const statuses = [entry(), entry({ state: 'error', error: 'boom', failedPath: '/b', updatedAt: 6 })]
    const api = vi.fn((route: { path: string }) =>
      Promise.resolve(
        route.path === '/pipeline'
          ? { matches: [{ path: '/a', rule }], skippedRules: [] }
          : [statuses.length > 1 ? statuses.shift() : statuses[0]],
      ),
    )
    const base = { ...deps({ api: boundaryCast<ActionDeps['api']>(api, 'host') }), keepsPreviousAddress: () => keeps }
    const { loadDelivery, trackDelivery, snapshotDelivery } = useEditFormDelivery({
      deps: base,
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
    })
    await snapshotDelivery()
    await loadDelivery()
    trackDelivery(SAVED_AT, true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(base.toast.error).toHaveBeenCalledExactlyOnceWith(text, 10_000)
  })

  it('says a render that gave up has failed once its entry changed', async () => {
    const { deliveryWait, toast } = await followed([entry(), entry({ updatedAt: 6, staleFailed: true, stale: true })])
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('judges no failure when the status could not be read before the save', async () => {
    const { deliveryWait, toast } = await followed(
      [entry({ state: 'error', updatedAt: 6 }), entry({ state: 'draft', updatedAt: 7 })],
      SAVED_AT,
      60_000,
      new Error('unreachable'),
    )
    await vi.advanceTimersByTimeAsync(3000)
    expect(deliveryWait.value).toBe('pending')
    expect(toast.error).not.toHaveBeenCalled()
  })

  async function withdrawn(before: PublishStatusEntry | null, answers: PublishStatusEntry[], unreadable = false) {
    const first = vi.fn()
    const api = (
      unreadable
        ? first.mockRejectedValueOnce(new Error('unreachable'))
        : first.mockResolvedValueOnce(before === null ? [] : [before])
    ).mockImplementation(() => Promise.resolve([answers.length > 1 ? answers.shift() : answers[0]]))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 20_000,
    })
    await form.snapshotDelivery()
    await form.loadDelivery()
    api.mockClear()
    form.trackDelivery(SAVED_AT, true, true)
    return { ...form, api, toast }
  }

  it('follows a withdrawal of a delivered language until its entry is a draft', async () => {
    const { deliveryWait, deliveryEntry, toast } = await withdrawn(entry(), [
      entry(),
      entry({ updatedAt: 6, sourceUpdatedAt: 9 }),
      entry({ state: 'draft', updatedAt: 7, sourceUpdatedAt: null }),
    ])
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(deliveryWait.value).toBeNull()
    expect(deliveryEntry()?.state).toBe('draft')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['was a draft already', entry({ state: 'draft' })],
    ['had no entry', null],
  ])('follows nothing for a draft save of a language that %s', async (_case, before) => {
    const { deliveryWait, api } = await withdrawn(before, [entry({ state: 'draft' })])
    expect(deliveryWait.value).toBeNull()
    await vi.advanceTimersByTimeAsync(5000)
    expect(api).not.toHaveBeenCalled()
  })

  it('judges by the entry it had loaded when the status cannot be read before the save', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry()])
      .mockRejectedValueOnce(new Error('unreachable'))
      .mockResolvedValue([entry({ state: 'error', updatedAt: 6 })])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
    })
    await form.loadDelivery()
    await form.snapshotDelivery()
    form.trackDelivery(SAVED_AT, true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('says at the time limit what the entry says when nothing was known before the save', async () => {
    const { deliveryWait, toast, api } = await followed(
      Array.from({ length: 40 }, () => entry({ state: 'error', updatedAt: 6 })),
      SAVED_AT,
      60_000,
      new Error('unreachable'),
    )
    await vi.advanceTimersByTimeAsync(30_000)
    expect(deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
    const calls = api.mock.calls.length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(api).toHaveBeenCalledTimes(calls)
  })

  it('gives a status read that does not answer two seconds, and holds no save back longer', async () => {
    const api = vi.fn().mockImplementation(() => new Promise(() => {}))
    const form = useEditFormDelivery({ deps: deps({ api }), collection: 'pages', id: 'p1', locale: () => 'de' })
    let done = false
    void form.snapshotDelivery().then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(1900)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(done).toBe(true)
  })

  it('does not report a failure the loaded entry had not seen, written before the save, when the status cannot be read', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry()])
      .mockRejectedValueOnce(new Error('unreachable'))
      .mockResolvedValue([entry({ staleFailed: true, stale: true, updatedAt: 4 })])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
    })
    await form.loadDelivery()
    await form.snapshotDelivery()
    form.trackDelivery(SAVED_AT, true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(form.deliveryWait.value).toBe('pending')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('follows a withdrawal whose earlier state is unknown, and no withdrawal of a language that had no entry', async () => {
    const unknown = await withdrawn(null, [entry()], true)
    expect(unknown.deliveryWait.value).toBe('pending')
  })

  it('holds nobody up with a status read that does not answer, and takes the answer when it comes', async () => {
    let answer: (value: PublishStatusEntry[]) => void = () => {}
    const api = vi.fn().mockImplementation(
      () =>
        new Promise<PublishStatusEntry[]>((resolve) => {
          answer = resolve
        }),
    )
    const form = useEditFormDelivery({ deps: deps({ api }), collection: 'pages', id: 'p1', locale: () => 'de' })
    let done = false
    void form.loadDelivery().then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(2100)
    expect(done).toBe(true)
    answer([entry()])
    await vi.advanceTimersByTimeAsync(0)
    expect(form.delivery.value).toEqual([entry()])
    expect(form.deliveryLoading.value).toBe(false)
  })

  it('follows a change made elsewhere from the entry it had loaded, to the version of that change', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry()])
      .mockResolvedValueOnce([entry()])
      .mockResolvedValue([entry({ updatedAt: 9, sourceUpdatedAt: 9 })])
    const form = useEditFormDelivery({
      deps: deps({ api }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
    })
    await form.loadDelivery()
    await form.followChange(() => Promise.resolve({ savedAt: 8, withdrawing: false }))
    expect(form.deliveryWait.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    expect(form.deliveryWait.value).toBeNull()
  })

  it('follows a withdrawal made elsewhere even when loading it reads the new status already', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry()])
      .mockResolvedValue([entry({ state: 'draft', updatedAt: 9, sourceUpdatedAt: null })])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
    })
    await form.loadDelivery()
    await form.followChange(async () => {
      await form.loadDelivery()
      return { savedAt: 8, withdrawing: true }
    })
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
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
    const { trackDelivery, noteDeliveryToast, toast } = await followed([
      entry(),
      entry({ state: 'error', error: 'boom', updatedAt: 6 }),
    ])
    const dismiss = toast.dismiss
    noteDeliveryToast(7)
    await vi.advanceTimersByTimeAsync(1000)
    expect(dismiss).toHaveBeenCalledWith(7)
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(toast.error.mock.invocationCallOrder[0] ?? 0)
    trackDelivery(6, true)
    noteDeliveryToast(8)
    expect(dismiss).toHaveBeenLastCalledWith(8)
  })

  it('follows nothing for a delivery that is not queued, and a new save ends the earlier follow', async () => {
    const { trackDelivery, deliveryWait, api } = await followed([entry(), entry()])
    trackDelivery(SAVED_AT, false)
    expect(deliveryWait.value).toBeNull()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })
})

describe('useEditFormDelivery: a failed render that is tried again, and a caller without the status right', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const failedOnce = entry({
    state: 'error',
    error: 'x',
    stale: true,
    staleError: 'x',
    updatedAt: 9,
    sourceUpdatedAt: 5,
  })

  async function followedRetry(answers: PublishStatusEntry[]) {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry()])
      .mockResolvedValueOnce([entry()])
      .mockImplementation(() => Promise.resolve([answers.length > 1 ? answers.shift() : answers[0]]))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
      overduePollMs: 1000,
    })
    await form.snapshotDelivery()
    await form.loadDelivery()
    form.trackDelivery(5, true)
    return { form, toast }
  }

  it('says it is being retried, once, never turns overdue,', async () => {
    const { form, toast } = await followedRetry([failedOnce])
    await vi.advanceTimersByTimeAsync(1000)
    expect(form.deliveryWait.value).toBe('retrying')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(form.deliveryWait.value).toBe('retrying')
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^editorStatus\.live\.error editorStatus\.live\.(keepsPrevious|notOnline)$/),
      expect.any(Number),
    )
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('says at once that the first render of a published draft failed, when the queue ran it before the status was read', async () => {
    const firstFailed = entry({
      state: 'error',
      path: null,
      publishedAt: null,
      error: 'x',
      stale: true,
      staleError: 'x',
      updatedAt: 6,
      sourceUpdatedAt: null,
    })
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry({ state: 'draft', path: null, publishedAt: null })])
      .mockResolvedValue([firstFailed])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    await form.snapshotDelivery()
    await form.loadDelivery()
    form.trackDelivery(5, true)
    expect(form.deliveryWait.value).toBe('retrying')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(form.deliveryWait.value).toBe('retrying')
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^editorStatus\.live\.error editorStatus\.live\.(keepsPrevious|notOnline)$/),
      expect.any(Number),
    )
    expect(toast.info).not.toHaveBeenCalled()
  })

  it.each([
    ['a failure that is tried again', failedOnce, 'retrying', 'editorStatus.live.error'],
    ['a failure that is not', { ...failedOnce, stale: false, staleError: null }, null, 'editorStatus.live.error'],
  ])('announces %s once for a delivery that ran within the save', async (_case, failed, wait, text) => {
    const api = vi.fn().mockResolvedValueOnce([entry()]).mockResolvedValue([failed])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    await form.snapshotDelivery()
    await form.loadDelivery()
    form.trackDelivery(5, false, false, true)
    expect(form.deliveryWait.value).toBe(wait)
    await vi.advanceTimersByTimeAsync(3000)
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(text), expect.any(Number))
  })

  it('says nothing and follows nothing for a delivery that ran within the save and went through', async () => {
    const { form, toast } = await followedRetry([entry()])
    form.trackDelivery(1, false, false, true)
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['went through', entry({ updatedAt: 12, sourceUpdatedAt: 5 }), 0],
    ['was given up again', { ...failedOnce, staleFailed: true }, 1],
  ])('follows a render started again by hand until it %s', async (_case, last, errors) => {
    const waiting = { ...failedOnce, staleError: null }
    const api = vi.fn().mockResolvedValueOnce([waiting]).mockResolvedValue([last])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    form.followRetry()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(2)
    expect(form.delivery.value).toEqual([last])
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(errors)
  })

  it('reads the status at once after a render by hand and says it went through, or names the cause and what visitors see', async () => {
    const reason = '/a: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'
    const handled = async (answer: PublishStatusEntry) => {
      const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
      const form = useEditFormDelivery({
        deps: deps({ api: vi.fn().mockResolvedValue([answer]), toast }),
        collection: 'pages',
        id: 'p1',
        locale: () => 'de',
        pollMs: [1000],
        giveUpAfterMs: 5000,
      })
      form.followRetry()
      await vi.advanceTimersByTimeAsync(0)
      return { form, toast }
    }
    const { form, toast } = await handled(entry({ updatedAt: 12 }))
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('editorStatus.rerendered')
    expect(form.deliveryWait.value).toBeNull()
    const refused = await handled({ ...failedOnce, staleFailed: true, staleError: reason })
    expect(refused.toast.error).toHaveBeenCalledExactlyOnceWith(
      'editorStatus.live.errorCause editorStatus.live.keepsPrevious',
      expect.any(Number),
    )
    expect(refused.toast.success).not.toHaveBeenCalled()
  })

  it('waits for an answer rather than calling the failure before the render a new one', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([{ ...failedOnce, staleFailed: true }])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([entry({ updatedAt: 12 })])
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    await form.loadDelivery()
    form.followRetry()
    await vi.advanceTimersByTimeAsync(0)
    expect(toast.error).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('editorStatus.rerendered')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('replaces the message of the attempt before, and takes it down when the next one goes through', async () => {
    const failed = { ...failedOnce, staleFailed: true }
    const api = vi
      .fn()
      .mockResolvedValueOnce([failed])
      .mockResolvedValueOnce([{ ...failed, updatedAt: 13 }])
      .mockResolvedValue([entry({ updatedAt: 14 })])
    let last = 0
    const shown = new Set<number>()
    const toast = {
      success: vi.fn(),
      error: vi.fn(() => {
        shown.add(++last)
        return last
      }),
      info: vi.fn(),
      dismiss: vi.fn((id: number) => {
        shown.delete(id)
      }),
    }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    form.followRetry()
    await vi.advanceTimersByTimeAsync(0)
    expect([...shown]).toEqual([1])
    form.followRetry()
    await vi.advanceTimersByTimeAsync(0)
    expect([...shown]).toEqual([2])
    form.followRetry()
    await vi.advanceTimersByTimeAsync(0)
    expect([...shown]).toEqual([])
    expect(toast.success).toHaveBeenCalledOnce()
  })

  it('stops waiting when the retry renders the page', async () => {
    const { form } = await followedRetry([failedOnce, entry({ updatedAt: 12, sourceUpdatedAt: 5 })])
    await vi.advanceTimersByTimeAsync(2000)
    expect(form.deliveryWait.value).toBeNull()
  })

  it('follows nothing for a caller who may not read the delivery status', async () => {
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const testDeps = deps({ toast })
    testDeps.capabilities.hasVerb = vi.fn(() => false)
    const form = useEditFormDelivery({
      deps: testDeps,
      collection: 'pages',
      id: 'p1',
      pollMs: [1000],
      giveUpAfterMs: 2000,
    })
    await form.followChange(() => Promise.resolve({ savedAt: 5, withdrawing: false }))
    expect(form.deliveryWait.value).toBeNull()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('becomes overdue although the status route never answers', async () => {
    const api = vi.fn().mockImplementation(() => new Promise(() => {}))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }
    const form = useEditFormDelivery({
      deps: deps({ api, toast }),
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
    })
    form.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(form.deliveryWait.value).toBe('overdue')
  })
})

describe('useEditFormDelivery: polls, rights and a withdrawal that failed', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const toasts = () => ({ success: vi.fn(), error: vi.fn(() => 7), info: vi.fn(), dismiss: vi.fn() })
  const following = (api: unknown, over: Partial<ActionDeps> = {}) => {
    const toast = toasts()
    const testDeps = deps({ api: boundaryCast<ActionDeps['api']>(api, 'json'), toast, ...over })
    const form = useEditFormDelivery({
      deps: testDeps,
      collection: 'pages',
      id: 'p1',
      locale: () => 'de',
      pollMs: [1000],
      giveUpAfterMs: 5000,
      overduePollMs: 1000,
    })
    return { form, toast, testDeps }
  }

  it('aborts the previous read before the next one, so no more than one stays open on a route that never answers', async () => {
    const signals: AbortSignal[] = []
    const api = vi.fn(
      (_route: unknown, options?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          if (options?.signal === undefined) return
          signals.push(options.signal)
          options.signal.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const { form } = following(api)
    form.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api.mock.calls.length).toBeGreaterThan(3)
    expect(signals).toHaveLength(api.mock.calls.length)
    expect(signals.filter((signal) => !signal.aborted).length).toBeLessThanOrEqual(1)
  })

  it('says nothing and stops when the status right is lost during a follow', async () => {
    const { form, toast, testDeps } = following(vi.fn().mockResolvedValue([entry()]))
    form.trackDelivery(5, true)
    testDeps.capabilities.hasVerb = vi.fn(() => false)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('names an administrator instead of the events tab to someone who cannot open it', async () => {
    const { form, toast, testDeps } = following(vi.fn().mockResolvedValue([entry()]))
    testDeps.capabilities.has = vi.fn(() => false)
    form.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(8000)
    expect(toast.info).toHaveBeenCalledExactlyOnceWith('editorStatus.delivery.overdueAdmin', expect.any(Number))
  })

  it('closes the red toast once a retry rendered the page', async () => {
    const failedOnce = entry({ state: 'error', error: 'x', stale: true, staleError: 'x', updatedAt: 9 })
    const api = vi
      .fn()
      .mockResolvedValueOnce([failedOnce])
      .mockResolvedValue([entry({ updatedAt: 12, sourceUpdatedAt: 5 })])
    const { form, toast } = following(api)
    form.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(form.deliveryWait.value).toBeNull()
    expect(toast.dismiss).toHaveBeenCalledWith(7)
  })

  it.each([
    ['is tried again', false, 'retrying', 'editorStatus.delivery.withdrawRetrying'],
    ['gave up', true, null, 'editorStatus.delivery.withdrawFailed'],
  ])(
    'says the page is still online when a withdrawal failed and %s, although its entry did not change',
    async (_case, gaveUp, wait, text) => {
      const failed = entry({ stale: true, staleSince: 9, staleError: 'x', staleFailed: gaveUp })
      const api = vi.fn().mockResolvedValueOnce([entry()]).mockResolvedValue([failed])
      const { form, toast } = following(api)
      await form.snapshotDelivery()
      form.trackDelivery(5, true, true)
      await vi.advanceTimersByTimeAsync(1000)
      expect(form.deliveryWait.value).toBe(wait)
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(text), expect.any(Number))
    },
  )

  it.each([
    ['is left alone while its mark is the one from before', 3, 'pending'],
    ['counts once the withdrawal marked the page again', 9, 'retrying'],
  ])('an earlier failed render with the same error %s', async (_case, staleSince, wait) => {
    const earlier = entry({ stale: true, staleSince: 3, staleError: 'x' })
    const api = vi
      .fn()
      .mockResolvedValueOnce([earlier])
      .mockResolvedValue([{ ...earlier, staleSince }])
    const { form } = following(api)
    await form.snapshotDelivery()
    form.trackDelivery(5, true, true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(form.deliveryWait.value).toBe(wait)
  })
})
