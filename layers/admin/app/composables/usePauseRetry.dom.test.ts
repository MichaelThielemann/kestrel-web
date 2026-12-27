import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import type { ServerPause } from '../utils/server-pause'
import { usePauseRetry } from './usePauseRetry'

const paused: ServerPause = { reason: 'reference-index-building', failed: false, retryable: true, retryAfterSeconds: 5 }
let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function mounted(pauses: (ServerPause | null)[] = [paused]) {
  const reload = vi.fn()
  const states = pauses.map((initial) => ref(initial))
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        for (const state of states) usePauseRetry(() => state.value, reload)
        return () => h('div')
      },
    }),
  )
  onTestFinished(() => wrapper.unmount())
  return { reload, states, wrapper }
}

const turn = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

describe('usePauseRetry', () => {
  it('asks again after the wait the answer names, and again while the pause stays', async () => {
    const { reload } = await mounted()
    await turn(4)
    expect(reload).not.toHaveBeenCalled()
    await turn(1)
    expect(reload).toHaveBeenCalledTimes(1)
    await turn(5)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('stops once the pause is over', async () => {
    const { reload, states } = await mounted()
    states[0]!.value = null
    await nextTick()
    await turn(30)
    expect(reload).not.toHaveBeenCalled()
  })

  it('runs one timer for every part that waits', async () => {
    const { reload } = await mounted([paused, paused])
    expect(vi.getTimerCount()).toBe(1)
    await turn(5)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('asks nothing in a background tab, and at once when it comes back', async () => {
    const { reload } = await mounted()
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await turn(30)
    expect(reload).not.toHaveBeenCalled()
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await turn(0)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('leaves no timer when the view is left', async () => {
    const { reload, wrapper } = await mounted()
    wrapper.unmount()
    await turn(30)
    expect(reload).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for the person where the pause is not one to retry', async () => {
    const { reload } = await mounted([{ ...paused, retryable: false }])
    await turn(30)
    expect(reload).not.toHaveBeenCalled()
  })

  it('tells the reload that no person asked, so that it does not keep an idle session alive', async () => {
    const { reload } = await mounted()
    await turn(5)
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await turn(0)
    expect(reload.mock.calls).toEqual([[true], [true]])
  })

  it('goes on asking for one part while the request of another hangs', async () => {
    const hanging = vi.fn(() => new Promise<void>(() => {}))
    const other = vi.fn()
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          usePauseRetry(() => paused, hanging)
          usePauseRetry(() => paused, other)
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    await turn(15)
    expect(hanging).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(3)
  })
})
