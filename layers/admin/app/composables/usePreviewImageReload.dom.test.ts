import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminSchema, MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { notifyMediaFramed } from './useMediaChanges'
import { usePreviewImageReload } from './usePreviewImageReload'

const { schema, apiCalls, polled } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: ['images'],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  const apiCalls: string[] = []
  const polled: { counts: MediaVariantCounts } = { counts: { done: 1, pending: 2, error: 0, failed: 0 } }
  return { schema, apiCalls, polled }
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
    return Promise.resolve({
      items: ids
        .split(',')
        .filter(Boolean)
        .map((id) => mediaItem({ id, variantCounts: { ...polled.counts } })),
      total: 1,
    })
  },
)

function mediaItem(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'used',
    filename: 'a.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: '/media/used/a.jpg',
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
    variantCounts: { done: 1, pending: 2, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    ...over,
  }
}

async function mountProbe(used: readonly string[]) {
  const reload = vi.fn()
  const Probe = defineComponent({
    setup() {
      usePreviewImageReload((id) => used.includes(id), reload)
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  return { wrapper, reload }
}

describe('usePreviewImageReload', () => {
  afterEach(() => {
    apiCalls.splice(0)
    polled.counts = { done: 1, pending: 2, error: 0, failed: 0 }
    vi.useRealTimers()
  })

  it('reloads only once the variants of a reframed image of the page are rendered, not while they are pending', async () => {
    vi.useFakeTimers()
    const { wrapper, reload } = await mountProbe(['used'])

    await notifyMediaFramed(mediaItem())
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toEqual(['used'])
    expect(reload).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1000)
    expect(reload).not.toHaveBeenCalled()

    polled.counts = { done: 3, pending: 0, error: 0, failed: 0 }
    await vi.advanceTimersByTimeAsync(2000)
    expect(reload).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(20000)
    expect(reload).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('reloads after a render that ended with failed sizes too, since the others are new', async () => {
    vi.useFakeTimers()
    const { wrapper, reload } = await mountProbe(['used'])
    polled.counts = { done: 2, pending: 0, error: 0, failed: 1 }

    await notifyMediaFramed(mediaItem())
    await vi.advanceTimersByTimeAsync(0)
    expect(reload).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('reloads at once when the saved framing left no variant to render', async () => {
    const { wrapper, reload } = await mountProbe(['used'])

    await notifyMediaFramed(mediaItem({ variantCounts: { done: 3, pending: 0, error: 0, failed: 0 } }))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(apiCalls).toEqual([])
    wrapper.unmount()
  })

  it('neither follows nor reloads for an image the page does not use', async () => {
    vi.useFakeTimers()
    const { wrapper, reload } = await mountProbe(['used'])

    await notifyMediaFramed(mediaItem({ id: 'elsewhere' }))
    await notifyMediaFramed(
      mediaItem({ id: 'elsewhere-done', variantCounts: { done: 3, pending: 0, error: 0, failed: 0 } }),
    )
    await vi.advanceTimersByTimeAsync(10000)
    expect(apiCalls).toEqual([])
    expect(reload).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops following and never reloads once the preview is gone', async () => {
    vi.useFakeTimers()
    const { wrapper, reload } = await mountProbe(['used'])

    await notifyMediaFramed(mediaItem())
    await vi.advanceTimersByTimeAsync(0)
    expect(apiCalls).toHaveLength(1)
    wrapper.unmount()

    polled.counts = { done: 3, pending: 0, error: 0, failed: 0 }
    await vi.advanceTimersByTimeAsync(20000)
    expect(apiCalls).toHaveLength(1)
    expect(reload).not.toHaveBeenCalled()

    await notifyMediaFramed(mediaItem({ variantCounts: { done: 3, pending: 0, error: 0, failed: 0 } }))
    expect(reload).not.toHaveBeenCalled()
  })
})
