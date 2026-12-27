import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import type { AdminSchema, MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { useMediaLibraryUploads } from './useMediaLibraryUploads'

const { schema, polled, server, uploads } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: ['images'],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  const polled: string[][] = []
  const server: { items: unknown[] } = { items: [] }
  const uploads: { onReady?: (item: unknown) => void } = {}
  return { schema, polled, server, uploads }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (_route: unknown, options?: { query?: { ids?: string } }) => {
  polled.push(options?.query?.ids?.split(',') ?? [])
  return Promise.resolve({ items: server.items, total: server.items.length })
})

vi.mock('./useMediaUpload', async () => {
  const { ref: vueRef } = await import('vue')
  return {
    useMediaUpload: (options: { onReady: (item: unknown) => void }) => {
      uploads.onReady = options.onReady
      return { queue: vueRef([]), active: vueRef(false), summary: vueRef(null), dismiss: () => {} }
    },
  }
})

const counts = (done: number, pending: number): MediaVariantCounts => ({ done, pending, error: 0, failed: 0 })

function file(id: string, variantCounts: MediaVariantCounts, version = 1): MediaItem {
  return {
    id,
    filename: `${id}.jpg`,
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: `/media/${id}/${id}.jpg?v=${version}`,
    available: true,
    createdAt: 1,
    updatedAt: version,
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

async function mountProbe(initial: MediaItem[]) {
  const files = shallowRef<readonly MediaItem[]>(initial)
  let api: ReturnType<typeof useMediaLibraryUploads> | undefined
  const Probe = defineComponent({
    setup() {
      api = useMediaLibraryUploads({
        folder: ref(''),
        view: ref('grid' as const),
        files,
        listedIds: computed(() => new Set(files.value.map((f) => f.id))),
        fetchLibrary: () => Promise.resolve(),
        t: (key: string) => key,
        root: ref(null),
      })
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe)
  if (!api) throw new Error('expected the composable to run during setup')
  const list = async (items: MediaItem[]) => {
    files.value = items
    await nextTick()
  }
  return { wrapper, api, list }
}

describe('useMediaLibraryUploads and a newer list', () => {
  afterEach(() => {
    polled.splice(0)
    server.items = []
    vi.useRealTimers()
  })

  it('takes back the delayed mark of a picture the list reports as rendered', async () => {
    vi.useFakeTimers()
    server.items = [file('a', counts(7, 6))]
    const { wrapper, api, list } = await mountProbe([file('a', counts(7, 6))])
    await vi.advanceTimersByTimeAsync(11 * 60 * 1000)
    expect(api.stalledIds.value.has('a')).toBe(true)

    await list([file('a', counts(13, 0))])
    expect(api.stalledIds.value.has('a')).toBe(false)
    expect(api.variantResults.value.get('a')?.variantCounts).toEqual(counts(13, 0))
    wrapper.unmount()
  })

  it('lets the list win over the poll result of a picture changed after it was rendered', async () => {
    vi.useFakeTimers()
    server.items = [file('a', counts(13, 0), 2)]
    const { wrapper, api, list } = await mountProbe([file('a', counts(7, 6))])
    await vi.advanceTimersByTimeAsync(0)
    expect(api.variantResults.value.has('a')).toBe(true)

    const newer = file('a', counts(13, 0), 3)
    await list([newer])
    expect(api.variantResults.value.get('a')).toEqual({
      variants: newer.variants,
      variantCounts: newer.variantCounts,
      available: true,
    })
    wrapper.unmount()
  })

  it('announces an upload that the list reports as rendered before a poll does', async () => {
    vi.useFakeTimers()
    server.items = [file('u', counts(7, 6))]
    const { wrapper, api, list } = await mountProbe([])
    uploads.onReady?.({ filename: 'u.jpg', result: file('u', counts(7, 6)) })
    await vi.advanceTimersByTimeAsync(0)
    await list([file('u', counts(13, 0))])
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.announcement.value).not.toBe('')
    expect(api.followUp.value).not.toBe('media.upload.processing')
    wrapper.unmount()
  })

  it('announces an upload marked delayed that the list later reports as rendered', async () => {
    vi.useFakeTimers()
    server.items = [file('u', counts(7, 6))]
    const { wrapper, api, list } = await mountProbe([])
    uploads.onReady?.({ filename: 'u.jpg', result: file('u', counts(7, 6)) })
    await vi.advanceTimersByTimeAsync(11 * 60 * 1000)
    expect(api.stalledIds.value.has('u')).toBe(true)

    await list([file('u', counts(13, 0))])
    await vi.advanceTimersByTimeAsync(2000)
    expect(api.stalledIds.value.has('u')).toBe(false)
    expect(api.announcement.value).not.toBe('')
    wrapper.unmount()
  })

  it('stops asking for a picture that left the list, and keeps asking for an upload', async () => {
    vi.useFakeTimers()
    server.items = [file('a', counts(7, 6)), file('u', counts(7, 6))]
    const { wrapper, list } = await mountProbe([file('a', counts(7, 6))])
    await vi.advanceTimersByTimeAsync(0)
    uploads.onReady?.({ filename: 'u.jpg', result: file('u', counts(7, 6)) })
    await list([file('a', counts(7, 6)), file('u', counts(7, 6))])
    await vi.advanceTimersByTimeAsync(1000)
    server.items = [file('u', counts(7, 6))]
    await list([])
    polled.splice(0)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(polled.length).toBeGreaterThan(0)
    expect(polled.every((ids) => ids.join() === 'u')).toBe(true)
    wrapper.unmount()
  })
})
