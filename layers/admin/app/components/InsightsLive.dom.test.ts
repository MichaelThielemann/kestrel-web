import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { ref } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import InsightsLive from './InsightsLive.vue'

const manifest = boundaryCast<InsightsManifest>({ modules: [], pipelines: [] }, 'json')

const loadStats = vi.hoisted(() => vi.fn(() => Promise.resolve(null)))

vi.mock('#kestrel-admin/composables/useInsights', () => ({
  useInsights: () => ({ stats: ref(null), statsError: ref(null), loadStats }),
}))

describe('InsightsLive', () => {
  it('reads the figures on mount and again in the background every five seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest }, shallow: true })
    expect(loadStats.mock.calls).toEqual([[{ background: false }]])
    await vi.advanceTimersByTimeAsync(4999)
    expect(loadStats).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(loadStats.mock.calls).toEqual([[{ background: false }], [{ background: true }]])
    wrapper.unmount()
  })
})
