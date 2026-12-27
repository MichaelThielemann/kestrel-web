import { computed, defineComponent, h, reactive } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, EventDeliveryStatus, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { clearSystemAttention, type SystemArea } from './systemAttentionState'
import { useSystemAttention } from './useSystemAttention'
import { useAccountReset } from './useAccountReset'
import { useToast } from './useToast'

const { schema, apiCalls, timeouts, backgroundFlags, apiHandler, ALL, PATHS } = vi.hoisted(() => {
  const PATHS = {
    events: '/admin/events/delivery',
    delivery: '/admin/publish-status/pages',
    images: '/admin/images/status',
    replication: '/admin/replication/status',
    migrations: '/admin/migrations',
  }
  const ALL: Record<string, { method: 'GET'; path: string }> = {
    eventsDeliveryStatus: { method: 'GET', path: PATHS.events },
    pagesStaleStatus: { method: 'GET', path: PATHS.delivery },
    publishAllPages: { method: 'GET', path: '/admin/publish-all' },
    imagesStatus: { method: 'GET', path: PATHS.images },
    replicationStatus: { method: 'GET', path: PATHS.replication },
    listMigrations: { method: 'GET', path: PATHS.migrations },
  }
  const schema: { capabilities: Record<string, { method: 'GET'; path: string }> } = { capabilities: {} }
  const apiCalls: string[] = []
  const timeouts: (number | undefined)[] = []
  const backgroundFlags: boolean[] = []
  const apiHandler = { fn: (_path: string): Promise<unknown> => Promise.resolve({}) }
  return { schema, apiCalls, timeouts, backgroundFlags, apiHandler, ALL, PATHS }
})

const liveSchema = reactive(schema)

mockNuxtImport('useSchema', () => () => ({
  schema: computed((): AdminSchema => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: boundaryCast<AdminSchema['capabilities']>(liveSchema.capabilities, 'json'),
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (route: { path: string; method: string }, options?: { background?: boolean; timeout?: number }) => {
    apiCalls.push(route.path)
    timeouts.push(options?.timeout)
    backgroundFlags.push(options?.background === true)
    return apiHandler.fn(route.path)
  },
)

const EVENTS_ONLY = { eventsDeliveryStatus: ALL.eventsDeliveryStatus! }

function delivery(over: Partial<EventDeliveryStatus> = {}): EventDeliveryStatus {
  return { dead: 0, scope: 'store', since: null, lastDeadAt: null, ...over }
}

const notes = (...codes: string[]) => ({ notes: codes.map((code) => ({ code, text: 'x' })) })

const quiet = (): Record<string, unknown> => ({
  [PATHS.events]: delivery(),
  [PATHS.delivery]: { failed: 0 },
  [PATHS.images]: { failed: { variants: 0, recent: [] } },
  [PATHS.replication]: notes(),
  [PATHS.migrations]: { applied: [], pending: [] },
})

function serving(over: Record<string, unknown> = {}): void {
  const answers = { ...quiet(), ...over }
  apiHandler.fn = (path) => {
    const next = answers[path]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  }
}

const calls = (area: SystemArea) => apiCalls.filter((path) => path === PATHS[area]).length

function answering(...answers: (EventDeliveryStatus | Error)[]): void {
  let call = 0
  apiHandler.fn = () => {
    const next = answers[Math.min(call++, answers.length - 1)]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  }
}

async function mountProbe(options?: { poll?: boolean }) {
  let api: ReturnType<typeof useSystemAttention> | undefined
  const Probe = defineComponent({
    setup() {
      api = useSystemAttention(options)
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!api) throw new Error('expected useSystemAttention to run during setup')
  return { wrapper, api }
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

const dead = (api: ReturnType<typeof useSystemAttention>) => api.answer('events')?.dead ?? 0

describe('useSystemAttention', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    liveSchema.capabilities = ALL
  })

  afterEach(() => {
    apiCalls.splice(0)
    timeouts.splice(0)
    backgroundFlags.splice(0)
    useToast().clear()
    clearSystemAttention()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
    setHidden(false)
    vi.useRealTimers()
  })

  it('names nothing while every area is quiet', async () => {
    serving()
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual([])
    wrapper.unmount()
  })

  it.each<[SystemArea, unknown]>([
    ['events', delivery({ dead: 1 })],
    ['delivery', { failed: 2 }],
    ['images', { failed: { variants: 140, recent: [] } }],
    ['replication', notes('lock-lost')],
    ['migrations', { applied: [], pending: [{ collection: 'pages', version: 2 }] }],
  ])('names %s alone when only that area has something to do', async (area, answer) => {
    serving({ [PATHS[area]]: answer })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual([area])
    wrapper.unmount()
  })

  it('names the areas in a fixed order', async () => {
    serving({
      [PATHS.migrations]: { applied: [], pending: [{}] },
      [PATHS.images]: { failed: { variants: 1, recent: [] } },
    })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(['migrations', 'images'])
    wrapper.unmount()
  })

  it.each([
    ['a replication note that only informs', notes('empty-start'), []],
    [
      'a superseded generation that is still kept',
      { notes: [{ code: 'superseded-generation', text: 'x', supersededGeneration: 'a', keptUntil: 5 }] },
      ['replication'],
    ],
    [
      'a superseded generation the replica has dropped',
      { notes: [{ code: 'superseded-generation', text: 'x', supersededGeneration: 'a', keptUntil: null }] },
      [],
    ],
  ])('reads %s', async (_name, answer, expected) => {
    serving({ [PATHS.replication]: answer })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(expected)
    wrapper.unmount()
  })

  it.each<[string, unknown, SystemArea[]]>([
    ['a replica that is behind', notes('sync-behind'), ['replication']],
    ['another writer', notes('other-writer'), ['replication']],
    ['a restore written elsewhere', notes('restore-elsewhere'), ['replication']],
    ['an ordered restore that is still open', notes('restore-prepared'), ['replication']],
    ['a start on local data', notes('local-start'), ['replication']],
    ['a restore that has been applied', notes('restore-applied'), []],
    [
      'a write back that fails',
      { notes: [{ code: 'write-back-failed', text: 'x', failing: true, reason: 'storage-full' }] },
      ['replication'],
    ],
    ['a write back that works again', { notes: [{ code: 'write-back-failed', text: 'x', failing: false }] }, []],
  ])('reads %s', async (_name, answer, expected) => {
    serving({ [PATHS.replication]: answer })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(expected)
    wrapper.unmount()
  })

  it('names a lost lock as a real error and a replica that is behind as none', async () => {
    serving({ [PATHS.replication]: notes('lock-lost'), [PATHS.images]: { failed: { variants: 1, recent: [] } } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.errors.value).toEqual(['replication'])
    api.begin('replication').answer(boundaryCast<ReplicationStatusWithNote>(notes('sync-behind'), 'json'))
    expect(api.errors.value).toEqual([])
    wrapper.unmount()
  })

  it('keeps polling the events while another area hangs, and ends every request after a while', async () => {
    serving()
    const base = apiHandler.fn
    apiHandler.fn = (path) => (path === PATHS.images ? new Promise(() => {}) : base(path))
    const { wrapper } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(90_000)
    expect(calls('events')).toBe(4)
    expect(calls('images')).toBe(1)
    expect(timeouts.every((timeout) => timeout !== undefined && timeout > 0 && timeout < 30_000)).toBe(true)
    wrapper.unmount()
  })

  it('asks again at the next turn for an area a page could not load, and keeps what it held', async () => {
    serving({ [PATHS.images]: { failed: { variants: 1, recent: [] } } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    api.begin('images').failed()
    expect(api.areas.value).toEqual(['images'])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(calls('images')).toBe(2)
    wrapper.unmount()
  })

  it('asks less and less often for an area that keeps failing, at most every five minutes, and at the usual pace again once it answers', async () => {
    liveSchema.capabilities = EVENTS_ONLY
    apiHandler.fn = () => Promise.reject(new Error('boom'))
    const { wrapper, api } = await mountProbe({ poll: true })
    const asked: number[] = []
    for (let second = 0; second <= 1_080; second += 30) {
      const before = apiCalls.length
      await vi.advanceTimersByTimeAsync(second === 0 ? 0 : 30_000)
      if (second === 0 || apiCalls.length > before) asked.push(second)
    }
    expect(asked).toEqual([0, 30, 90, 210, 450, 750, 1_050])
    setHidden(true)
    setHidden(false)
    expect(apiCalls).toHaveLength(asked.length)

    api.begin('events').answer(delivery())
    await vi.advanceTimersByTimeAsync(60_000)
    expect(apiCalls.length).toBeGreaterThan(asked.length)
    wrapper.unmount()
  })

  it('leaves a failure count that covers this process only out', async () => {
    serving({ [PATHS.events]: delivery({ dead: 2, scope: 'process', since: 1 }) })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual([])
    wrapper.unmount()
  })

  it('asks nothing for an area without its right or without a tab to open', async () => {
    liveSchema.capabilities = { pagesStaleStatus: ALL.pagesStaleStatus!, listMigrations: ALL.listMigrations! }
    serving({ [PATHS.delivery]: { failed: 3 }, [PATHS.migrations]: { applied: [], pending: [{}] } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(600_000)
    expect([...new Set(apiCalls)]).toEqual([PATHS.migrations])
    expect(api.areas.value).toEqual(['migrations'])
    wrapper.unmount()
  })

  it('keeps the other areas when one endpoint answers with an error', async () => {
    serving({ [PATHS.images]: new Error('boom'), [PATHS.migrations]: { applied: [], pending: [{}] } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(['migrations'])
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('asks for events every half minute and for the other areas at most every five minutes, all in the background', async () => {
    serving()
    const { wrapper } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(5)
    await vi.advanceTimersByTimeAsync(270_000)
    expect(calls('events')).toBe(10)
    expect(calls('images')).toBe(1)
    await vi.advanceTimersByTimeAsync(60_000)
    for (const area of ['delivery', 'images', 'replication', 'migrations'] as const) expect(calls(area)).toBe(2)
    expect(backgroundFlags.every((flag) => flag)).toBe(true)
    wrapper.unmount()
  })

  it('asks each endpoint once for the rail and a view that reads the same area', async () => {
    serving({ [PATHS.images]: { failed: { variants: 1, recent: [] } } })
    const rail = await mountProbe({ poll: true })
    const view = await mountProbe()
    const outcome = await view.api.read('images')
    await vi.advanceTimersByTimeAsync(0)
    expect(calls('images')).toBe(1)
    expect(outcome.ok).toBe(true)
    view.wrapper.unmount()
    rail.wrapper.unmount()
  })

  it('takes the answer a page reports and drops an older one that arrives after it', async () => {
    let resolveLoad: (answer: unknown) => void = () => {}
    apiHandler.fn = () =>
      new Promise((resolve) => {
        resolveLoad = resolve
      })
    liveSchema.capabilities = EVENTS_ONLY
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    api.begin('events').answer(delivery({ dead: 0 }))
    resolveLoad(delivery({ dead: 3 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(0)
    wrapper.unmount()
  })

  it('lowers the number at once when a page reports the fixed state', async () => {
    serving({ [PATHS.images]: { failed: { variants: 3, recent: [] } } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(['images'])
    api.begin('images').answer({
      sizes: [],
      job: null,
      orphaned: { sizes: [], variants: 0 },
      registrySeen: true,
      failed: { variants: 0, recent: [] },
    })
    expect(api.areas.value).toEqual([])
    wrapper.unmount()
  })

  it('empties the state on a change of account', async () => {
    serving({ [PATHS.images]: { failed: { variants: 3, recent: [] } } })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.areas.value).toEqual(['images'])
    let reset: () => void = () => {}
    const Resetter = await mountSuspended(
      defineComponent({
        setup() {
          reset = useAccountReset()
          return () => h('div')
        },
      }),
    )
    reset()
    expect(api.areas.value).toEqual([])
    Resetter.unmount()
    wrapper.unmount()
  })
})

describe('useSystemAttention for events', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    liveSchema.capabilities = EVENTS_ONLY
  })

  afterEach(() => {
    apiCalls.splice(0)
    backgroundFlags.splice(0)
    useToast().clear()
    clearSystemAttention()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
    setHidden(false)
    vi.useRealTimers()
  })

  it('reports zero and nothing to show while no event is dead', async () => {
    answering(delivery({ dead: 3 }), delivery({ dead: 0 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(3)
    await api.refresh('events')
    expect(dead(api)).toBe(0)
    wrapper.unmount()
  })

  it('reports the dead events of the queue scope', async () => {
    answering(delivery({ dead: 3, scope: 'store' }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(3)
    wrapper.unmount()
  })

  it('reports nothing for the process scope, which a retry cannot lower', async () => {
    answering(delivery({ dead: 2, scope: 'process', since: 1 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    expect(api.areas.value).toEqual([])
    wrapper.unmount()
  })

  it('sends no request without the delivery status capability', async () => {
    liveSchema.capabilities = {}
    answering(delivery({ dead: 3 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(120_000)
    expect(apiCalls).toEqual([])
    expect(dead(api)).toBe(0)
    await api.refresh('events')
    expect(apiCalls).toEqual([])
    wrapper.unmount()
  })

  it('drops a held count to zero when the capability goes away', async () => {
    answering(delivery({ dead: 3 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(3)
    liveSchema.capabilities = {}
    await vi.advanceTimersByTimeAsync(30_000)
    expect(dead(api)).toBe(0)
    expect(apiCalls).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the last value and raises no toast when a load fails', async () => {
    answering(delivery({ dead: 4 }), new Error('boom'))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(4)
    await api.refresh('events')
    expect(apiCalls).toHaveLength(2)
    expect(dead(api)).toBe(4)
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('loads again on refresh', async () => {
    answering(delivery({ dead: 2 }), delivery({ dead: 0 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(2)
    await api.refresh('events')
    expect(dead(api)).toBe(0)
    wrapper.unmount()
  })

  it('sends its polling loads and a refresh as background requests', async () => {
    answering(delivery({ dead: 1 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(30_000)
    await api.refresh('events')
    expect(backgroundFlags).toEqual([true, true, true])
    wrapper.unmount()
  })

  it('polls on a timer and follows the count', async () => {
    answering(delivery({ dead: 1 }), delivery({ dead: 5 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(api)).toBe(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(dead(api)).toBe(5)
    wrapper.unmount()
  })

  it('pauses polling while the tab is hidden and loads once when it shows again', async () => {
    answering(delivery({ dead: 1 }))
    const { wrapper } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    setHidden(true)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(apiCalls).toHaveLength(1)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(2)
    wrapper.unmount()
  })

  it('runs no timer and no request after the component unmounts', async () => {
    answering(delivery({ dead: 1 }))
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(300_000)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    expect(dead(api)).toBe(1)
  })

  it('schedules no timer when the component unmounts while a load is still running', async () => {
    let resolveLoad: (status: EventDeliveryStatus) => void = () => {}
    apiHandler.fn = () =>
      new Promise((resolve) => {
        resolveLoad = resolve
      })
    const { wrapper, api } = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    wrapper.unmount()
    resolveLoad(delivery({ dead: 2 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(apiCalls).toHaveLength(1)
    expect(dead(api)).toBe(2)
  })

  it('shares one count between every caller and starts no poll for a caller that opts out', async () => {
    answering(delivery({ dead: 2 }), delivery({ dead: 0 }))
    const first = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    const second = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    expect(dead(second.api)).toBe(2)
    await second.api.refresh('events')
    expect(dead(first.api)).toBe(0)
    second.wrapper.unmount()
    expect(vi.getTimerCount()).toBe(1)
    first.wrapper.unmount()
  })

  it('ignores a slower answer that was requested before a newer one arrived', async () => {
    const pending: ((status: EventDeliveryStatus) => void)[] = []
    apiHandler.fn = () =>
      new Promise((resolve) => {
        pending.push(resolve)
      })
    const rail = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    const page = await mountProbe()
    const refreshed = page.api.refresh('events')
    expect(pending).toHaveLength(2)
    const [poll, page2] = pending
    page2?.(delivery({ dead: 0 }))
    await refreshed
    expect(dead(page.api)).toBe(0)
    poll?.(delivery({ dead: 3 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(rail.api)).toBe(0)
    page.wrapper.unmount()
    rail.wrapper.unmount()
  })

  it('applies the answer of an older load when a newer load failed', async () => {
    const pending: { resolve: (status: EventDeliveryStatus) => void; reject: (error: Error) => void }[] = []
    let call = 0
    apiHandler.fn = () => {
      if (call++ === 0) return Promise.resolve(delivery({ dead: 3 }))
      return new Promise((resolve, reject) => {
        pending.push({ resolve, reject })
      })
    }
    const rail = await mountProbe({ poll: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(rail.api)).toBe(3)
    const page = await mountProbe()
    const refreshed = page.api.refresh('events')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(pending).toHaveLength(2)
    const [older, newer] = pending
    newer?.reject(new Error('boom'))
    older?.resolve(delivery({ dead: 0 }))
    await refreshed
    await vi.advanceTimersByTimeAsync(0)
    expect(dead(rail.api)).toBe(0)
    page.wrapper.unmount()
    rail.wrapper.unmount()
  })

  it('discards an answer still in flight when the capability goes away before a later refresh', async () => {
    let resolveLoad: (status: EventDeliveryStatus) => void = () => {}
    apiHandler.fn = () =>
      new Promise((resolve) => {
        resolveLoad = resolve
      })
    const { wrapper, api } = await mountProbe()
    const running = api.refresh('events')
    expect(apiCalls).toHaveLength(1)
    liveSchema.capabilities = {}
    await api.refresh('events')
    resolveLoad(delivery({ dead: 7 }))
    await running
    expect(dead(api)).toBe(0)
    expect(apiCalls).toHaveLength(1)
    wrapper.unmount()
  })

  it('sends a fresh request for every refresh, even while another load is running', async () => {
    const pending: ((status: EventDeliveryStatus) => void)[] = []
    apiHandler.fn = () =>
      new Promise((resolve) => {
        pending.push(resolve)
      })
    const { wrapper, api } = await mountProbe()
    const first = api.refresh('events')
    const second = api.refresh('events')
    expect(apiCalls).toHaveLength(2)
    pending[0]?.(delivery({ dead: 5 }))
    pending[1]?.(delivery({ dead: 0 }))
    await Promise.all([first, second])
    expect(dead(api)).toBe(0)
    wrapper.unmount()
  })
})
