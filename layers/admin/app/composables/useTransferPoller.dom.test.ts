import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'
import { useTransferPoller } from './useTransferPoller'

const t: Translate = (key) => key

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function follow(read: (within: ReturnType<typeof useTransferPoller>['within']) => Promise<void>) {
  let poller: ReturnType<typeof useTransferPoller> | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        poller = useTransferPoller(t, {
          id: () => 'job-1',
          runs: () => true,
          read: () => read(poller!.within),
          said: () => 'failed',
          gone: () => {},
          ended: () => {},
        })
        return () => h('div')
      },
    }),
  )
  return { poller: poller!, wrapper }
}

describe('useTransferPoller', () => {
  it('aborts the open read and drops its limit once the view is left', async () => {
    let signal: AbortSignal | undefined
    const { poller, wrapper } = await follow((within) =>
      within((given) => {
        signal = given
        return new Promise<void>(() => {})
      }),
    )
    const timers = vi.getTimerCount()
    const open = poller.readNow()
    expect(signal?.aborted).toBe(false)

    wrapper.unmount()
    await open

    expect(signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBeLessThanOrEqual(timers)
  })

  const unavailable = (retryAfterSeconds: number) =>
    new ApiError(503, 'x', 'TRANSIENT', true, undefined, undefined, { retryAfterSeconds })

  it.each([
    ['waits as long as a busy server asks', 60, 59_000, 2000],
    ['keeps its own longer pause', 1, 2900, 200],
  ])('%s before the next read', async (_title, asked, early, rest) => {
    let reads = 0
    const { poller, wrapper } = await follow(() => {
      reads += 1
      return Promise.reject(unavailable(asked))
    })
    await poller.readNow()

    await vi.advanceTimersByTimeAsync(early)
    expect(reads).toBe(1)
    await vi.advanceTimersByTimeAsync(rest)
    expect(reads).toBe(2)
    wrapper.unmount()
  })
})
