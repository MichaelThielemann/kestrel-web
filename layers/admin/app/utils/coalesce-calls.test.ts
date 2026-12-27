import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { coalesceCalls } from './coalesce-calls'

describe('coalesceCalls', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs once on the trailing edge after a burst of requests', () => {
    const run = vi.fn()
    const c = coalesceCalls(run, { waitMs: 300 })

    for (let i = 0; i < 5; i++) {
      c.request()
      vi.advanceTimersByTime(100)
    }
    expect(run).not.toHaveBeenCalled()

    vi.advanceTimersByTime(199)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('runs again for a request that arrives after a run', () => {
    const run = vi.fn()
    const c = coalesceCalls(run, { waitMs: 300 })

    c.request()
    vi.advanceTimersByTime(300)
    c.request()
    vi.advanceTimersByTime(300)

    expect(run).toHaveBeenCalledTimes(2)
  })

  it('keeps a steady stream of requests running at the maximum wait, and still runs after the last one', () => {
    const run = vi.fn()
    const c = coalesceCalls(run, { waitMs: 300, maxWaitMs: 1000 })

    for (let i = 0; i < 25; i++) {
      c.request()
      vi.advanceTimersByTime(100)
    }
    expect(run).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(300)
    expect(run).toHaveBeenCalledTimes(3)
    expect(c.pending()).toBe(false)
  })

  it('runs a pending request at once on flush, and not again afterwards', () => {
    const run = vi.fn()
    const c = coalesceCalls(run, { waitMs: 300 })

    c.flush()
    expect(run).not.toHaveBeenCalled()

    c.request()
    expect(c.pending()).toBe(true)
    c.flush()
    expect(run).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('drops a pending request on cancel', () => {
    const run = vi.fn()
    const c = coalesceCalls(run, { waitMs: 300 })

    c.request()
    c.cancel()
    vi.advanceTimersByTime(1000)

    expect(run).not.toHaveBeenCalled()
    expect(c.pending()).toBe(false)
  })
})
