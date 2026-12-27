import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { usePictureJudge } from './usePictureJudge'

const { loads } = vi.hoisted(() => {
  const loads: (() => void)[] = []
  return { loads }
})

vi.mock('../utils/media-src', async (actual) => ({
  ...(await actual<typeof import('../utils/media-src')>()),
  loadImageSize: () =>
    new Promise((resolve) => {
      loads.push(() => resolve({ width: 10, height: 10 }))
    }),
}))

const unmeasured = (id: string): MediaItem => ({
  id,
  filename: `${id}.jpg`,
  folder: '',
  contentType: 'image/jpeg',
  size: 1,
  path: `/media/${id}.jpg`,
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
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
})

describe('usePictureJudge', () => {
  it('reads at most three originals at a time and the rest one after another', async () => {
    const Host = defineComponent({
      setup() {
        usePictureJudge(
          () => [{ width: 100, fit: 'inside' }],
          () => true,
        ).see(['a', 'b', 'c', 'd', 'e'].map(unmeasured))
        return () => h('div')
      },
    })
    await mountSuspended(Host)
    await flushPromises()
    expect(loads).toHaveLength(3)
    loads[0]!()
    await flushPromises()
    expect(loads).toHaveLength(4)
    for (let n = 1; n < 5; n++) {
      loads[n]!()
      await flushPromises()
    }
    expect(loads).toHaveLength(5)
  })
})
