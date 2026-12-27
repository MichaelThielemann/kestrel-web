import { onMounted, onUnmounted, watch } from 'vue'
import type { ServerPause } from '../utils/server-pause'

interface Waiting {
  seconds: number
  reload: () => unknown
  reading: boolean
}

const waiting = new Set<Waiting>()
let timer: ReturnType<typeof setTimeout> | undefined

const hidden = (): boolean => document.visibilityState === 'hidden'
const idle = (): Waiting[] => [...waiting].filter((entry) => !entry.reading)

function disarm(): void {
  clearTimeout(timer)
  timer = undefined
}

function arm(): void {
  const next = idle()
  if (timer !== undefined || next.length === 0 || hidden()) return
  timer = setTimeout(ask, Math.max(1, Math.min(...next.map((entry) => entry.seconds))) * 1000)
}

async function read(entry: Waiting): Promise<void> {
  entry.reading = true
  try {
    await entry.reload()
  } catch {
    return
  } finally {
    entry.reading = false
    arm()
  }
}

function ask(): void {
  disarm()
  if (hidden()) return
  for (const entry of idle()) void read(entry)
  arm()
}

function onVisibility(): void {
  if (hidden()) disarm()
  else ask()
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
 * comes back. A request that has not answered holds back only its own part. `reload` reads again and is handed
 * `true`: it passes that as `background` on its requests, which no person asked for. A pause that is not retryable
 * waits for the person.
 */
export function usePauseRetry(pause: () => ServerPause | null, reload: (background: true) => unknown): void {
  let entry: Waiting | null = null
  let stop: (() => void) | null = null

  onMounted(() => {
    stop = watch(
      pause,
      (current) => {
        const seconds = current?.retryable ? current.retryAfterSeconds : undefined
        if (entry !== null && seconds === entry.seconds) return
        if (entry !== null) leave(entry)
        entry = seconds === undefined ? null : { seconds, reload: () => reload(true), reading: false }
        if (entry !== null) join(entry)
      },
      { immediate: true },
    )
  })

  onUnmounted(() => {
    stop?.()
    if (entry !== null) leave(entry)
    entry = null
  })
}
