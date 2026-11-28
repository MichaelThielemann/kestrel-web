import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { useEditFormDelivery } from './useEditFormDelivery'
import type { ActionDeps } from '../actions/types'

const entry: PublishStatusEntry = {
  type: 'pages', docId: 'p1', locale: 'de', state: 'live', path: '/seite', error: null, publishedAt: 1,
  stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: null, updatedAt: 1,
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
        hasVerb: vi.fn(() => true),
        verbRoute: vi.fn(() => ({ method: 'GET' as const, path: '/pages/p1/publish-status' })),
      },
    }
    let followed: ReturnType<typeof useEditFormDelivery> | undefined
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        followed = useEditFormDelivery({ deps, collection: 'pages', id: 'p1', locale: () => 'de', pollMs: [1000] })
        return () => h('div')
      },
    }))
    await followed?.loadDelivery()
    followed?.trackDelivery(entry, true)
    expect(followed?.deliveryWait.value).toBe('pending')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api).toHaveBeenCalledTimes(1)
  })
})
