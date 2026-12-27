import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminSchema, MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { useSharedVariantWatch } from './useSharedVariantWatch'

const { schema, apiCalls, counts, gate } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: ['images'],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  const apiCalls: string[] = []
  const counts = new Map<string, MediaVariantCounts>()
  const gate: { held: Promise<void> | null } = { held: null }
  return { schema, apiCalls, counts, gate }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (_route: { path: string; method: string }, options?: { query?: { ids?: string } }) => {
    const ids = options?.query?.ids ?? ''
    apiCalls.push(ids)
    const page = {
      items: ids
        .split(',')
        .filter(Boolean)
        .map((id) => mediaItem(id, counts.get(id) ?? pending())),
      total: 1,
    }
    return (gate.held ?? Promise.resolve()).then(() => page)
  },
)

function pending(): MediaVariantCounts {
  return { done: 1, pending: 2, error: 0, failed: 0 }
}

function mediaItem(id: string, variantCounts: MediaVariantCounts): MediaItem {
  return {
    id,
    filename: 'a.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: `/media/${id}/a.jpg`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts,
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

async function mountProbe() {
  let watcher: ReturnType<typeof useSharedVariantWatch> | undefined
  const Probe = defineComponent({
    setup() {
      watcher = useSharedVariantWatch()
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!watcher) throw new Error('expected useSharedVariantWatch to run during setup')
  return { wrapper, watcher }
}

describe('useSharedVariantWatch', () => {
  afterEach(() => {
    apiCalls.splice(0)
    counts.clear()
    gate.held = null
    vi.useRealTimers()
  })

  it('sends one request per poll cycle for three subscribers of the same image and settles each of them', async () => {
    vi.useFakeTimers()
    const probes = [await mountProbe(), await mountProbe(), await mountProbe()]
    const ready = probes.map(() => vi.fn())
    probes.forEach(({ watcher }, index) => {
      watcher.subscribe('img', { onReady: ready[index] })
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toEqual(['img'])
    await vi.advanceTimersByTimeAsync(1000)
    expect(apiCalls).toEqual(['img', 'img'])
    await vi.advanceTimersByTimeAsync(2000)
    expect(apiCalls).toHaveLength(3)
    expect(probes.map(({ watcher }) => watcher.entryFor('img')?.variantCounts.pending)).toEqual([2, 2, 2])

    counts.set('img', { done: 3, pending: 0, error: 0, failed: 0 })
    await vi.advanceTimersByTimeAsync(4000)
    expect(apiCalls).toHaveLength(4)
    for (const fn of ready) expect(fn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(60000)
    expect(apiCalls).toHaveLength(4)
    for (const { wrapper } of probes) wrapper.unmount()
  })

  it('asks every ten seconds once the backoff is used up', async () => {
    vi.useFakeTimers()
    const probe = await mountProbe()
    probe.watcher.subscribe('img', { onReady: () => {} })
    for (const pause of [0, 1000, 2000, 4000, 8000]) await vi.advanceTimersByTimeAsync(pause)
    expect(apiCalls).toHaveLength(5)
    await vi.advanceTimersByTimeAsync(9999)
    expect(apiCalls).toHaveLength(5)
    await vi.advanceTimersByTimeAsync(1)
    expect(apiCalls).toHaveLength(6)
    probe.wrapper.unmount()
  })

  it('asks at once when a hidden tab shows again', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'hidden')
    })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    const probe = await mountProbe()
    probe.watcher.subscribe('img', { onReady: () => {} })
    await vi.advanceTimersByTimeAsync(5000)
    expect(apiCalls).toHaveLength(0)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    probe.wrapper.unmount()
  })

  it('keeps polling while any subscriber holds the image and stops with the last release', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    const ready = vi.fn()
    first.watcher.subscribe('img', { onReady: ready })
    second.watcher.subscribe('img', { onReady: ready })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    first.watcher.release('img')
    await vi.advanceTimersByTimeAsync(1000)
    expect(apiCalls).toHaveLength(2)

    second.watcher.release('img')
    expect(second.watcher.entryFor('img')).toBeUndefined()
    counts.set('img', { done: 3, pending: 0, error: 0, failed: 0 })
    await vi.advanceTimersByTimeAsync(60000)
    expect(apiCalls).toHaveLength(2)
    expect(ready).not.toHaveBeenCalled()
    first.wrapper.unmount()
    second.wrapper.unmount()
  })

  it('counts a repeated subscription from the same component once', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    const firstReady = vi.fn()
    const secondReady = vi.fn()
    first.watcher.subscribe('img', { onReady: () => {} })
    first.watcher.subscribe('img', { onReady: firstReady })
    second.watcher.subscribe('img', { onReady: secondReady })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    second.watcher.release('img')
    await vi.advanceTimersByTimeAsync(1000)
    expect(apiCalls).toHaveLength(2)

    first.watcher.release('img')
    await vi.advanceTimersByTimeAsync(60000)
    expect(apiCalls).toHaveLength(2)
    first.wrapper.unmount()
    second.wrapper.unmount()
  })

  it('stops polling once the last subscribing component unmounts', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    first.watcher.subscribe('img', {})
    second.watcher.subscribe('img', {})
    await vi.advanceTimersByTimeAsync(0)

    first.wrapper.unmount()
    await vi.advanceTimersByTimeAsync(1000)
    expect(apiCalls).toHaveLength(2)

    second.wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(apiCalls).toHaveLength(2)
  })

  it('polls distinct images separately, each on its own schedule', async () => {
    vi.useFakeTimers()
    const { wrapper, watcher } = await mountProbe()
    const readyA = vi.fn()
    const readyB = vi.fn()
    watcher.subscribe('a', { onReady: readyA })
    watcher.subscribe('b', { onReady: readyB })
    await vi.advanceTimersByTimeAsync(0)
    expect([...apiCalls].sort()).toEqual(['a', 'b'])

    counts.set('a', { done: 3, pending: 0, error: 0, failed: 0 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(readyA).toHaveBeenCalledTimes(1)
    expect(readyB).not.toHaveBeenCalled()

    apiCalls.splice(0)
    await vi.advanceTimersByTimeAsync(30000)
    expect(new Set(apiCalls)).toEqual(new Set(['b']))
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60000)
  })

  it('clears the last answer when a fresh render is followed, asks again at once and leaves settled subscribers alone', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    const firstReady = vi.fn()
    const secondReady = vi.fn()
    counts.set('img', { done: 3, pending: 0, error: 0, failed: 0 })
    first.watcher.subscribe('img', { onReady: firstReady })
    await vi.advanceTimersByTimeAsync(0)
    expect(firstReady).toHaveBeenCalledTimes(1)

    counts.set('img', pending())
    second.watcher.subscribe('img', { onReady: secondReady }, { fresh: true })
    expect(second.watcher.entryFor('img')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(2)
    expect(second.watcher.entryFor('img')?.variantCounts.pending).toBe(2)
    expect(secondReady).not.toHaveBeenCalled()
    expect(firstReady).toHaveBeenCalledTimes(1)
    first.wrapper.unmount()
    second.wrapper.unmount()
  })

  it('ignores an answer asked for before a fresh render was followed and asks again once it arrives', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    const firstReady = vi.fn()
    const secondReady = vi.fn()
    let open = () => {}
    gate.held = new Promise<void>((resolve) => {
      open = resolve
    })
    counts.set('img', { done: 3, pending: 0, error: 0, failed: 0 })
    first.watcher.subscribe('img', { onReady: firstReady })
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)

    counts.set('img', pending())
    second.watcher.subscribe('img', { onReady: secondReady }, { fresh: true })
    gate.held = null
    open()
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(2)
    expect(firstReady).not.toHaveBeenCalled()
    expect(secondReady).not.toHaveBeenCalled()
    expect(first.watcher.entryFor('img')?.variantCounts.pending).toBe(2)
    first.wrapper.unmount()
    second.wrapper.unmount()
  })

  it('marks an image stalled for every subscriber after ten minutes without a count change', async () => {
    vi.useFakeTimers()
    const first = await mountProbe()
    const second = await mountProbe()
    first.watcher.subscribe('img', {})
    second.watcher.subscribe('img', {})
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000 + 20000)
    expect(first.watcher.isStalled('img')).toBe(true)
    expect(second.watcher.isStalled('img')).toBe(true)
    const calls = apiCalls.length
    await vi.advanceTimersByTimeAsync(60000)
    expect(apiCalls).toHaveLength(calls)
    first.wrapper.unmount()
    second.wrapper.unmount()
  })
})
