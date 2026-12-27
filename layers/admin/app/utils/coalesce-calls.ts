export interface CoalesceCallsOptions {
  /** Quiet time after the last request before the run. */
  waitMs: number
  /** Longest time a pending run may be put off by further requests; a steady stream of requests still runs at this pace. */
  maxWaitMs?: number
}

export interface CoalescedCalls {
  /** Asks for a run; the run follows the last request on the trailing edge. */
  request: () => void
  /** Runs a pending request at once; does nothing when none is pending. */
  flush: () => void
  /** Drops a pending request without running it. */
  cancel: () => void
  /** Whether a request waits for its run. */
  pending: () => boolean
}

/** Folds a burst of requests into one trailing call of `run`, so that the last request is always followed by a run. */
export function coalesceCalls(run: () => void, opts: CoalesceCallsOptions): CoalescedCalls {
  let timer: ReturnType<typeof setTimeout> | null = null
  let firstAt = 0

  function clear(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function fire(): void {
    clear()
    run()
  }

  function request(): void {
    const now = Date.now()
    if (timer === null) firstAt = now
    clear()
    const left =
      opts.maxWaitMs === undefined ? opts.waitMs : Math.min(opts.waitMs, Math.max(0, firstAt + opts.maxWaitMs - now))
    timer = setTimeout(fire, left)
  }

  function flush(): void {
    if (timer !== null) fire()
  }

  return { request, flush, cancel: clear, pending: () => timer !== null }
}
