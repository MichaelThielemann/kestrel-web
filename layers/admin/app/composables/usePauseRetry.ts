import { onMounted, onUnmounted, watch } from 'vue'
import type { ServerPause } from '../utils/server-pause'

interface Waiting {
  seconds: number
  reload: () => unknown
}

const waiting = new Set<Waiting>()
let timer: ReturnType<typeof setTimeout> | undefined
let reloading = false

const hidden = (): boolean => document.visibilityState === 'hidden'

function disarm(): void {
  clearTimeout(timer)
  timer = undefined
}

function arm(): void {
  if (timer !== undefined || reloading || waiting.size === 0 || hidden()) return
  timer = setTimeout(() => { void ask() }, Math.max(1, Math.min(...[...waiting].map((entry) => entry.seconds))) * 1000)
}

async function ask(): Promise<void> {
  disarm()
  if (reloading || hidden()) return
  reloading = true
  try {
    await Promise.allSettled([...waiting].map(async (entry) => { await entry.reload() }))
  } finally {
    reloading = false
  }
  arm()
}

function onVisibility(): void {
  if (hidden()) disarm()
  else if (waiting.size > 0) void ask()
}

function join(entry: Waiting): void {
  if (waiting.size === 0) document.addEventListener('visibilitychange', onVisibility, { passive: true })
  waiting.add(entry)
  arm()
}

function leave(entry: Waiting): void {
  if (!waiting.delete(entry) || waiting.size > 0) return
  disarm()
  document.removeEventListener('visibilitychange', onVisibility)
}

/**
 * Asks again for what the server refused with a pause, after the wait its answer names, for as long as `pause` holds:
 * one timer for every part of the page that waits, none while the tab is in the background, and at once when it
 * comes back. `reload` reads again; the part that uses it shows the answer. A pause that is not retryable waits for
 * the person.
 */
export function usePauseRetry(pause: () => ServerPause | null, reload: () => unknown): void {
  let entry: Waiting | null = null
  let stop: (() => void) | null = null

  onMounted(() => {
    stop = watch(pause, (current) => {
      const seconds = current?.retryable ? current.retryAfterSeconds : undefined
      if (entry !== null && seconds === entry.seconds) return
      if (entry !== null) leave(entry)
      entry = seconds === undefined ? null : { seconds, reload: () => reload() }
      if (entry !== null) join(entry)
    }, { immediate: true })
  })

  onUnmounted(() => {
    stop?.()
    if (entry !== null) leave(entry)
    entry = null
  })
}
