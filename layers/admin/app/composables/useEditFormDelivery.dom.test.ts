import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { useEditFormDelivery } from './useEditFormDelivery'
import type { ActionDeps } from '../actions/types'

const entry: PublishStatusEntry = {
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
}

async function mounted(api: ActionDeps['api'], over: { giveUpAfterMs?: number } = {}) {
  const deps: ActionDeps = {
    api,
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
  }
  let composable: ReturnType<typeof useEditFormDelivery> | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        composable = useEditFormDelivery({
          deps,
          collection: 'pages',
          id: 'p1',
          locale: () => 'de',
          pollMs: [1000],
          ...over,
        })
        return () => h('div')
      },
    }),
  )
  if (composable === undefined) throw new Error('the composable was not set up')
  return { followed: composable, wrapper }
}

describe('useEditFormDelivery in a mounted editor', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('stops reloading the status when the editor is left', async () => {
    const api = vi.fn().mockResolvedValue([entry])
    const deps: ActionDeps = {
      api,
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
    }
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          followed = useEditFormDelivery({ deps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000] })
          return () => h('div')
        },
      }),
    )
    await followed?.loadDelivery()
    followed?.trackDelivery(5, true)
    expect(followed?.deliveryWait.value).toBe('pending')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('checks at once when the tab becomes visible while overdue, and stops listening once the editor is left', async () => {
    const changed: PublishStatusEntry = { ...entry, publishedAt: 9, updatedAt: 9, sourceUpdatedAt: 9 }
    const answers: PublishStatusEntry[][] = [[entry], ...Array.from({ length: 8 }, () => [entry]), [changed]]
    const api = vi.fn().mockImplementation(() => Promise.resolve(answers.shift() ?? [changed]))
    const deps: ActionDeps = {
      api,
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
    }
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          followed = useEditFormDelivery({
            deps,
            collection: 'pages',
            id: 'p1',
            locale: () => 'de',
            pollMs: [1000],
            giveUpAfterMs: 5000,
            overduePollMs: 3_600_000,
          })
          return () => h('div')
        },
      }),
    )
    await followed?.loadDelivery()
    followed?.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(8000)
    expect(followed?.deliveryWait.value).toBe('overdue')
    expect(add).toHaveBeenCalledWith('visibilitychange', expect.any(Function), { passive: true })
    const calls = api.mock.calls.length
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(50)
    expect(api.mock.calls.length).toBeGreaterThan(calls)
    for (let i = 0; i < 6 && followed?.deliveryWait.value !== null; i++) {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(50)
    }
    expect(followed?.deliveryWait.value).toBeNull()
    expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    wrapper.unmount()
  })

  it('loads the status as an ordinary request and follows it with background requests', async () => {
    const api = vi.fn().mockResolvedValue([entry])
    const deps: ActionDeps = {
      api,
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
    }
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          followed = useEditFormDelivery({ deps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000] })
          return () => h('div')
        },
      }),
    )
    await followed?.loadDelivery()
    followed?.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.mock.calls.map((call: unknown[]) => call[1])).toMatchObject([
      { background: false },
      { background: true },
    ])
    wrapper.unmount()
  })

  it('removes the visibility listener when the editor is left while overdue', async () => {
    const api = vi.fn().mockResolvedValue([entry])
    const deps: ActionDeps = {
      api,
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
    }
    const remove = vi.spyOn(document, 'removeEventListener')
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          followed = useEditFormDelivery({
            deps,
            collection: 'pages',
            id: 'p1',
            locale: () => 'de',
            pollMs: [1000],
            giveUpAfterMs: 3000,
            overduePollMs: 3_600_000,
          })
          return () => h('div')
        },
      }),
    )
    await followed?.loadDelivery()
    followed?.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(6000)
    expect(followed?.deliveryWait.value).toBe('overdue')
    wrapper.unmount()
    expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    const calls = api.mock.calls.length
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(api).toHaveBeenCalledTimes(calls)
  })

  it('starts no follow when the editor was left while the status was being read', async () => {
    let answer: (entries: PublishStatusEntry[]) => void = () => {}
    const api = vi.fn().mockImplementation(
      () =>
        new Promise<PublishStatusEntry[]>((resolve) => {
          answer = resolve
        }),
    )
    const deps: ActionDeps = {
      api,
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
    }
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          followed = useEditFormDelivery({ deps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000] })
          return () => h('div')
        },
      }),
    )
    const running = followed?.followChange(() => Promise.resolve({ savedAt: 5, withdrawing: false }))
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    answer([entry])
    await running
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('waits with a failed read while the tab is hidden, asks once it is shown, and stops when the editor is left', async () => {
    let visibility: DocumentVisibilityState = 'visible'
    const spied = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    onTestFinished(() => spied.mockRestore())
    const api = vi.fn().mockRejectedValue(new Error('network error'))
    const { followed, wrapper } = await mounted(api)
    await followed.loadDelivery()

    visibility = 'hidden'
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(1)

    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(api).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  const answered = (status: number, details?: { retryAfterSeconds: number }) =>
    new ApiError(status, 'refused', '', false, undefined, undefined, details)

  const shownAgain = async (times: number) => {
    for (let i = 0; i < times; i++) {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    }
  }

  it.each([401, 403])('asks no more, also on a tab return, once an answer is status %i', async (status) => {
    const api = vi.fn().mockRejectedValueOnce(answered(500)).mockRejectedValue(answered(status))
    const { followed, wrapper } = await mounted(api)
    onTestFinished(() => wrapper.unmount())
    await followed.loadDelivery()
    await vi.advanceTimersByTimeAsync(1000)
    expect(api).toHaveBeenCalledTimes(2)

    await shownAgain(5)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('does not ask on a tab return before the wait the answer named is over', async () => {
    const api = vi.fn().mockRejectedValue(answered(503, { retryAfterSeconds: 30 }))
    const { followed, wrapper } = await mounted(api)
    onTestFinished(() => wrapper.unmount())
    await followed.loadDelivery()

    await shownAgain(3)
    expect(api).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('leaves no planned request behind when the tab was shown while a retry was on its way', async () => {
    let fail: (error: Error) => void = () => {}
    const api = vi
      .fn()
      .mockRejectedValueOnce(answered(500))
      .mockImplementationOnce(
        () =>
          new Promise<PublishStatusEntry[]>((_resolve, reject) => {
            fail = reject
          }),
      )
      .mockRejectedValue(answered(500))
    const { followed, wrapper } = await mounted(api)
    await followed.loadDelivery()
    followed.trackDelivery(5, true)
    const again = followed.recheckDelivery()
    await shownAgain(1)
    fail(answered(500))
    await again
    wrapper.unmount()
    const calls = api.mock.calls.length
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api).toHaveBeenCalledTimes(calls)
  })

  it('asks once after the pause when the tab is shown again and again while overdue', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce([entry])
      .mockRejectedValue(answered(503, { retryAfterSeconds: 30 }))
    const { followed, wrapper } = await mounted(api, { giveUpAfterMs: 5000 })
    onTestFinished(() => wrapper.unmount())
    await followed.loadDelivery()
    followed.trackDelivery(5, true)
    await vi.advanceTimersByTimeAsync(32_000)
    expect(followed.deliveryWait.value).toBe('overdue')
    const calls = api.mock.calls.length

    await shownAgain(5)
    expect(api).toHaveBeenCalledTimes(calls)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api).toHaveBeenCalledTimes(calls + 1)
  })
})
