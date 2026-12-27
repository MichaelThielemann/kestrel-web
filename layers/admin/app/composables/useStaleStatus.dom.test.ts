import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, watch } from 'vue'
import type { AdminSchema, StaleStatus, TypeStatus } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { useStaleStatus } from './useStaleStatus'
import { useSystemAttention } from './useSystemAttention'
import { holdSystemManager } from '../utils/reason-text'

const { schema, apiCalls, backgroundFlags, apiHandler } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { pagesStaleStatus: { method: 'GET', path: '/admin/publish-status/pages' } },
  }
  const apiCalls: string[] = []
  const backgroundFlags: boolean[] = []
  const apiHandler = { fn: (_path: string): Promise<unknown> => Promise.resolve({}) }
  return { schema, apiCalls, backgroundFlags, apiHandler }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (route: { path: string; method: string }, options?: { background?: boolean }) => {
    apiCalls.push(route.path)
    backgroundFlags.push(options?.background === true)
    return apiHandler.fn(route.path)
  },
)

function staleStatus(over: Partial<StaleStatus> = {}): StaleStatus {
  return {
    stale: 0,
    failed: 0,
    rendering: 0,
    unknown: 0,
    oldestStaleAt: null,
    abandoned: 0,
    exports: { indexes: null, llmsFull: null, search: null, data: null },
    undelivered: null,
    orphans: null,
    removals: 0,
    failures: { total: 0, retrying: 0, withoutType: 0 },
    withheld: { redirected: 0, gone: 0, redirectedFiles: 'keep' },
    ...over,
  }
}

function answering(...answers: StaleStatus[]): void {
  let call = 0
  apiHandler.fn = () => Promise.resolve(answers[Math.min(call++, answers.length - 1)])
}

async function mountProbe() {
  let api: ReturnType<typeof useStaleStatus> | undefined
  const Probe = defineComponent({
    setup() {
      api = useStaleStatus()
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!api) throw new Error('expected useStaleStatus to run during setup')
  return { wrapper, api }
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useStaleStatus', () => {
  beforeEach(() => holdSystemManager(true))

  afterEach(() => {
    holdSystemManager(false)
    apiCalls.splice(0)
    backgroundFlags.splice(0)
    schema.capabilities = { pagesStaleStatus: { method: 'GET', path: '/admin/publish-status/pages' } }
    schema.features = []
    delete schema.keepsPreviousAddress
    delete schema.llmsFull
    delete schema.search
    setHidden(false)
    vi.useRealTimers()
  })

  it('loads the counts once on mount and stays quiet while nothing waits', async () => {
    vi.useFakeTimers()
    answering(staleStatus({ failed: 1 }))
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.status.value).toEqual(staleStatus({ failed: 1 }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(apiCalls).toHaveLength(1)
    wrapper.unmount()
  })

  it('polls every two seconds while pages wait, tracks the progress and stops a few seconds after zero when no index export follows and the site writes no llms-full.txt', async () => {
    vi.useFakeTimers()
    const exported = {
      indexes: { at: 7, entries: 4, error: null, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    answering(
      staleStatus({ stale: 4 }),
      staleStatus({ stale: 3, exports: exported }),
      staleStatus({ stale: 1, exports: exported }),
      staleStatus({ exports: exported }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.status.value?.stale).toBe(4)
    expect(api.progress.value).toEqual({ done: 0, total: 4, percent: 0 })

    await vi.advanceTimersByTimeAsync(1999)
    expect(apiCalls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.status.value?.stale).toBe(3)
    expect(api.progress.value).toEqual({ done: 1, total: 4, percent: 25 })

    await vi.advanceTimersByTimeAsync(4000)
    expect(api.status.value?.stale).toBe(0)
    expect(api.progress.value).toBeNull()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls).toHaveLength(7)
    expect(backgroundFlags).toEqual(Array(7).fill(true))
    wrapper.unmount()
  })

  it('keeps polling until an llms-full export that ends long after the drain is shown', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const before = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 0, error: 'could not read the stored HTML', skipped: false },
      search: null,
      data: null,
    }
    const indexesOnly = { ...before, indexes: { at: 2, entries: 3, error: null, skipped: false } }
    const both = {
      ...indexesOnly,
      llmsFull: { at: 3, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    answering(
      staleStatus({ stale: 2, exports: before }),
      staleStatus({ exports: before }),
      ...Array.from({ length: 6 }, () => staleStatus({ exports: indexesOnly })),
      staleStatus({ exports: both }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.stale).toBe(0)
    await vi.advanceTimersByTimeAsync(12_000)
    expect(api.status.value?.exports.llmsFull?.error).toBe('could not read the stored HTML')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.exports).toEqual(both)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(apiCalls).toHaveLength(9)
    wrapper.unmount()
  })

  it('keeps polling until the search index export that trails the re-renders is shown', async () => {
    vi.useFakeTimers()
    schema.search = true
    const written = (at: number) => ({ at, entries: 3, error: null, skipped: false })
    const before = { indexes: written(1), llmsFull: null, search: written(1), data: null }
    const after = { ...before, search: written(3) }
    answering(
      staleStatus({ stale: 1, exports: before }),
      staleStatus({ exports: before }),
      staleStatus({ exports: before }),
      staleStatus({ exports: after }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(6000)
    expect(api.status.value?.exports.search?.at).toBe(3)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(apiCalls).toHaveLength(4)
    wrapper.unmount()
  })

  it('stops polling a minute after the drain when no llms-full export follows it', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    answering(staleStatus({ stale: 1 }), staleStatus())
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(2000)
    await vi.advanceTimersByTimeAsync(60_000)
    const calls = apiCalls.length
    expect(calls).toBeGreaterThan(25)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(apiCalls).toHaveLength(calls)
    wrapper.unmount()
  })

  it('reads out an llms-full export that failed after the backlog once, and then stops polling', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const written = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    const failedAt = (at: number) => ({
      ...written,
      llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false },
    })
    answering(
      staleStatus({ stale: 1, exports: written }),
      staleStatus({ exports: written }),
      staleStatus({ exports: written }),
      staleStatus({ exports: failedAt(5) }),
      staleStatus({ exports: failedAt(40) }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).toBe('Every published page shows its current content.')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).toBe('Every published page shows its current content.')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).toMatch(/^llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/)
    const said = api.announcement.value
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls).toHaveLength(4)
    expect(api.announcement.value).toBe(said)
    wrapper.unmount()
  })

  it('reads out an export that keeps failing with the same error once during a backlog, not on every poll that shows a newer failure', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const written = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    const failedAt = (at: number) => ({
      ...written,
      llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false },
    })
    answering(
      staleStatus({ stale: 9, exports: written }),
      staleStatus({ stale: 8, exports: failedAt(3000) }),
      staleStatus({ stale: 6, exports: failedAt(5000) }),
      staleStatus({ stale: 4, exports: failedAt(7000) }),
      staleStatus({ stale: 2, exports: failedAt(9000) }),
    )
    const { wrapper, api } = await mountProbe()
    const said: string[] = []
    const stop = watch(api.announcement, (text) => {
      if (text.startsWith('llms-full.txt')) said.push(text)
    })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(8000)
    expect(api.status.value?.exports.llmsFull?.at).toBe(9000)
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/)
    stop()
    wrapper.unmount()
  })

  it('reads out an export that still fails with the same error when watch() sees its next outcome', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const written = { at: 1, entries: 3, error: null, skipped: false }
    const failedAt = (at: number) => ({
      indexes: written,
      llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false },
      search: null,
      data: null,
    })
    answering(
      staleStatus({ exports: failedAt(1) }),
      staleStatus({ exports: failedAt(1) }),
      staleStatus({ exports: failedAt(9) }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(0)
    expect(api.announcement.value).toBe('')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.exports.llmsFull?.at).toBe(9)
    expect(api.announcement.value).toMatch(/^llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/)
    wrapper.unmount()
  })

  it('reads out an export that still fails with the same error after a drained backlog', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const written = { at: 1, entries: 3, error: null, skipped: false }
    const failedAt = (at: number) => ({
      indexes: written,
      llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false },
      search: null,
      data: null,
    })
    answering(
      staleStatus({ stale: 2, exports: failedAt(1) }),
      staleStatus({ exports: failedAt(1) }),
      staleStatus({ exports: failedAt(9) }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).toBe('Every published page shows its current content.')
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).toMatch(/^llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/)
    wrapper.unmount()
  })

  it('reads out a failure that repeats the one before once after watch() and once after the drain, not on the polls between', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const written = { at: 1, entries: 3, error: null, skipped: false }
    const failedAt = (at: number) => ({
      indexes: written,
      llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false },
      search: null,
      data: null,
    })
    answering(
      staleStatus({ exports: failedAt(1) }),
      staleStatus({ stale: 3, exports: failedAt(5) }),
      staleStatus({ stale: 2, exports: failedAt(7) }),
      staleStatus({ exports: failedAt(7) }),
      staleStatus({ exports: failedAt(9) }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    const said: string[] = []
    const stop = watch(api.announcement, (text) => {
      if (text.includes('llms-full.txt:')) said.push(text)
    })
    await api.watch(3)
    await vi.advanceTimersByTimeAsync(6000)
    expect(api.status.value?.exports.llmsFull?.at).toBe(9)
    expect(said).toHaveLength(2)
    expect(said.every((text) => /llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/.test(text))).toBe(true)
    stop()
    wrapper.unmount()
  })

  it('keeps the exports watch() waits for across the drain, so an index export during the backlog and the llms-full export after it end the wait', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const before = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    const indexed = { ...before, indexes: { at: 2, entries: 3, error: null, skipped: false } }
    const exported = { ...indexed, llmsFull: { at: 5, entries: 3, error: null, skipped: false } }
    answering(
      staleStatus({ exports: before }),
      staleStatus({ stale: 3, exports: before }),
      staleStatus({ stale: 1, exports: indexed }),
      staleStatus({ exports: indexed }),
      staleStatus({ exports: exported }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(3)
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.status.value?.stale).toBe(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.exports).toEqual(exported)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls).toHaveLength(5)
    wrapper.unmount()
  })

  it('waits for the llms-full export after a drain that comes more than a minute after watch()', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const before = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    const exported = { ...before, llmsFull: { at: 90, entries: 3, error: null, skipped: false } }
    answering(
      staleStatus({ exports: before }),
      ...Array.from({ length: 36 }, () => staleStatus({ stale: 2, exports: before })),
      staleStatus({ exports: before }),
      staleStatus({ exports: before }),
      staleStatus({ exports: exported }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(2)
    await vi.advanceTimersByTimeAsync(72_000)
    expect(api.status.value?.stale).toBe(0)
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.status.value?.exports).toEqual(exported)
    wrapper.unmount()
  })

  it('shows and reads out once a failed llms-full export that ends after the minute watch() waits, when the backlog drained late in it', async () => {
    vi.useFakeTimers()
    schema.llmsFull = true
    const before = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: { at: 1, entries: 3, error: null, skipped: false },
      search: null,
      data: null,
    }
    const failed = { ...before, llmsFull: { at: 61, entries: 0, error: 'EACCES: llms-full.txt', skipped: false } }
    answering(
      staleStatus({ exports: before }),
      ...Array.from({ length: 29 }, () => staleStatus({ stale: 2, exports: before })),
      staleStatus({ exports: before }),
      staleStatus({ exports: before }),
      staleStatus({ exports: failed }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(2)
    await vi.advanceTimersByTimeAsync(58_000)
    expect(api.status.value?.stale).toBe(0)
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.status.value?.exports).toEqual(failed)
    expect(api.announcement.value).toMatch(/^llms-full\.txt: Export failed at .+: EACCES: llms-full\.txt$/)
    const calls = apiCalls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls).toHaveLength(calls)
    wrapper.unmount()
  })

  it('shows and reads out once a failed index export that follows a drain while the site writes no llms-full.txt', async () => {
    vi.useFakeTimers()
    const written = {
      indexes: { at: 1, entries: 3, error: null, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    const failed = { ...written, indexes: { at: 3, entries: 0, error: 'EACCES: sitemap.xml', skipped: false } }
    answering(
      staleStatus({ stale: 2, exports: written }),
      staleStatus({ exports: written }),
      staleStatus({ exports: failed }),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.stale).toBe(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.exports).toEqual(failed)
    expect(api.announcement.value).toMatch(/^llms\.txt: Export failed at .+: EACCES: sitemap\.xml$/)
    const said = api.announcement.value
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls).toHaveLength(3)
    expect(api.announcement.value).toBe(said)
    wrapper.unmount()
  })

  it('keeps polling for the exports after watch() even when the backlog is already empty', async () => {
    vi.useFakeTimers()
    const exported = {
      indexes: { at: 9, entries: 4, error: null, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    answering(staleStatus(), staleStatus(), staleStatus({ exports: exported }))
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(0)
    expect(apiCalls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.exports).toEqual(exported)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(apiCalls.length).toBeLessThanOrEqual(5)
    wrapper.unmount()
  })

  it('counts the progress from the number just queued', async () => {
    vi.useFakeTimers()
    answering(staleStatus(), staleStatus({ stale: 8 }))
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    await api.watch(10)
    expect(api.progress.value).toEqual({ done: 2, total: 10, percent: 20 })
    wrapper.unmount()
  })

  it('pauses while the document is hidden and resumes at once when it is shown again', async () => {
    vi.useFakeTimers()
    answering(staleStatus({ stale: 5 }))
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    setHidden(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(apiCalls).toHaveLength(1)

    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(2)
    wrapper.unmount()
  })

  it('clears its timer and its listener when the component unmounts', async () => {
    vi.useFakeTimers()
    answering(staleStatus({ stale: 5 }))
    const removed = vi.spyOn(document, 'removeEventListener')
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    await vi.advanceTimersByTimeAsync(10_000)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    removed.mockRestore()
  })

  it('never has two requests in flight, and loads once more after one that a toggle or a queue started meanwhile', async () => {
    vi.useFakeTimers()
    let inFlight = 0
    let most = 0
    const pending: (() => void)[] = []
    apiHandler.fn = () => {
      inFlight++
      most = Math.max(most, inFlight)
      return new Promise((resolve) => {
        pending.push(() => {
          inFlight--
          resolve(staleStatus({ stale: 2 }))
        })
      })
    }
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    setHidden(true)
    setHidden(false)
    const queued = api.watch(5)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    pending.shift()?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(2)
    pending.shift()?.()
    await queued
    expect(most).toBe(1)
    expect(api.progress.value).toEqual({ done: 3, total: 5, percent: 60 })
    wrapper.unmount()
  })

  it('announces only when pages start waiting and when the backlog ends, not on every poll', async () => {
    vi.useFakeTimers()
    answering(
      staleStatus(),
      staleStatus({ stale: 3 }),
      staleStatus({ stale: 2 }),
      staleStatus({ stale: 1 }),
      staleStatus(),
    )
    const { wrapper, api } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.announcement.value).toBe('')

    await api.watch(3)
    expect(api.announcement.value).toBe(
      '3 pages wait to be re-rendered because content they show or redirects changed.',
    )
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.status.value?.stale).toBe(2)
    expect(api.announcement.value).toBe(
      '3 pages wait to be re-rendered because content they show or redirects changed.',
    )
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.status.value?.stale).toBe(0)
    expect(api.announcement.value).toBe('Every published page shows its current content.')
    wrapper.unmount()
  })

  it('keeps the load error and requests nothing without the capability', async () => {
    vi.useFakeTimers()
    apiHandler.fn = () =>
      Promise.reject(
        Object.assign(new Error('store busy'), {
          status: 503,
          data: { error: 'store busy', code: 'TRANSIENT', retryable: true },
        }),
      )
    const failing = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(failing.api.loadError.value).toBeTruthy()
    failing.wrapper.unmount()

    apiCalls.splice(0)
    backgroundFlags.splice(0)
    schema.capabilities = {}
    const without = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toEqual([])
    expect(without.api.available.value).toBe(false)
    without.wrapper.unmount()
  })

  it('shows the counts and the other types while the request of one type fails', async () => {
    schema.collections = ['pages', 'posts'].map((name) =>
      boundaryCast<AdminSchema['collections'][number]>(
        { name, capabilities: { typeStatus: { method: 'GET', path: `/admin/delivery-status/${name}` } } },
        'json',
      ),
    )
    const counts = staleStatus({ failed: 1, failures: { total: 1, retrying: 0, withoutType: 0 } })
    const listed = {
      failures: {
        total: 1,
        outputs: [
          { type: 'pages', docId: 'a', locale: '', path: '/a', what: 'render', error: 'x', since: 1, attemptsLeft: 1 },
        ],
      },
      withheld: { redirected: 0, gone: 0, outputs: [] },
      withoutText: { total: 0, outputs: [] },
    }
    apiHandler.fn = (path) =>
      path.endsWith('/publish-status/pages')
        ? Promise.resolve(counts)
        : path.endsWith('/posts')
          ? Promise.reject(new Error('boom'))
          : Promise.resolve(listed)

    const { wrapper, api } = await mountProbe()

    await vi.waitFor(() => expect(api.failedOutputs.value).toHaveLength(1))
    expect(api.status.value).toEqual(counts)
    expect(api.loadError.value).toBeNull()
    schema.collections = []
    wrapper.unmount()
  })

  describe('with the lists of the content types', () => {
    const collection = (name: string) =>
      boundaryCast<AdminSchema['collections'][number]>(
        { name, capabilities: { typeStatus: { method: 'GET', path: `/admin/delivery-status/${name}` } } },
        'json',
      )
    const listed = (path: string): TypeStatus => ({
      failures: {
        total: 1,
        outputs: [
          {
            type: 'pages',
            docId: path,
            locale: '',
            path: '/a',
            what: 'render',
            error: 'boom',
            since: 1,
            attemptsLeft: 1,
          },
        ],
      },
      withheld: { redirected: 0, gone: 0, outputs: [] },
      withoutText: { total: 0, outputs: [] },
    })
    const failing = (total: number): StaleStatus =>
      staleStatus({ stale: 1, failed: total, failures: { total, retrying: 0, withoutType: 0 } })

    beforeEach(() => {
      schema.collections = [collection('pages'), collection('posts')]
    })
    afterEach(() => {
      schema.collections = []
    })

    it('holds the counts back until the lists are there, on the first load and on later polls', async () => {
      vi.useFakeTimers()
      let status = failing(1)
      const gates: (() => void)[] = []
      apiHandler.fn = (path) =>
        path === '/admin/publish-status/pages'
          ? Promise.resolve(status)
          : new Promise((resolve) => {
              gates.push(() => resolve(listed(path)))
            })
      const release = async () => {
        for (const open of gates.splice(0)) open()
        await vi.advanceTimersByTimeAsync(0)
      }
      const { wrapper, api } = await mountProbe()
      await vi.advanceTimersByTimeAsync(0)

      expect(api.status.value).toBeNull()
      await release()
      expect(api.status.value?.failed).toBe(1)
      expect(api.failedOutputs.value).toHaveLength(2)

      status = failing(2)
      await vi.advanceTimersByTimeAsync(2000)
      expect(api.status.value?.failed).toBe(1)
      await release()
      expect(api.status.value?.failed).toBe(2)
      wrapper.unmount()
    })

    it('asks the redirect rules once per poll, about the previous addresses of all lists', async () => {
      vi.useFakeTimers()
      schema.features = ['redirects']
      schema.keepsPreviousAddress = true
      schema.capabilities = {
        ...schema.capabilities,
        matchRedirects: { method: 'POST', path: '/admin/redirects/match' },
      }
      const moved = (type: string): TypeStatus => ({
        failures: {
          total: 1,
          outputs: [
            {
              type,
              docId: type,
              locale: '',
              path: `/old-${type}`,
              failedPath: '/new',
              what: 'render',
              error: 'boom',
              since: 1,
              attemptsLeft: 1,
            },
          ],
        },
        withheld: { redirected: 0, gone: 0, outputs: [] },
        withoutText: { total: 0, outputs: [] },
      })
      const rule = { row: 1, from: '/old-posts', to: '/x', status: 301 }
      apiHandler.fn = (path) => {
        if (path === '/admin/publish-status/pages') return Promise.resolve(failing(2))
        if (path === '/admin/redirects/match')
          return Promise.resolve({
            matches: [
              { path: '/old-pages', rule: null },
              { path: '/old-posts', rule },
            ],
            skippedRules: [],
          })
        return Promise.resolve(moved(path.endsWith('posts') ? 'posts' : 'pages'))
      }
      const { wrapper, api } = await mountProbe()
      const asked = () => apiCalls.filter((path) => path === '/admin/redirects/match').length

      await vi.advanceTimersByTimeAsync(0)
      expect(api.failedOutputs.value.map((output) => [output.path, output.keepsPrevious])).toEqual([
        ['/old-pages', true],
        ['/old-posts', undefined],
      ])
      expect(asked()).toBe(1)
      await vi.advanceTimersByTimeAsync(2000)
      expect(asked()).toBe(2)
      expect(backgroundFlags).not.toContain(false)
      wrapper.unmount()
    })

    it('shows the lists that answer while another one fails', async () => {
      apiHandler.fn = (path) => {
        if (path === '/admin/publish-status/pages') return Promise.resolve(failing(1))
        return path.endsWith('posts') ? Promise.reject(new Error('down')) : Promise.resolve(listed(path))
      }
      const { wrapper, api } = await mountProbe()

      await vi.waitFor(() => expect(api.status.value?.failed).toBe(1))
      expect(api.failedOutputs.value.map((output) => output.docId)).toEqual(['/admin/delivery-status/pages'])
      expect(api.loadError.value).toBeNull()
      wrapper.unmount()
    })
  })

  it('hands the answer to the shared state even when the view is left while it is under way', async () => {
    let release!: (value: StaleStatus) => void
    apiHandler.fn = () =>
      new Promise<StaleStatus>((resolve) => {
        release = resolve
      })
    const { wrapper } = await mountProbe()
    const attention = useSystemAttention()
    wrapper.unmount()
    release(staleStatus({ failed: 2 }))
    await vi.waitFor(() => expect(attention.answer('delivery')?.failed).toBe(2))
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })
})
