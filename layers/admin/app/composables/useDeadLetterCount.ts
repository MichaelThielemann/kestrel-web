import { computed, onMounted, onUnmounted } from 'vue'
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

const POLL_MS = 30_000

export interface DeadLetterCountOptions {
  /** Load on mount and poll while the document is visible. Pass `false` to read and refresh the shared count without a timer of its own. Defaults to `true`. */
  poll?: boolean
}

/** Forgets the count at once; an answer to a load started before is dropped. */
export function clearDeadLetterCount(): void {
  const latest = useState<number>('kestrel-admin-dead-letter-seq', () => 0)
  const applied = useState<number>('kestrel-admin-dead-letter-applied', () => 0)
  applied.value = ++latest.value
  useState<number>('kestrel-admin-dead-letter-count', () => 0).value = 0
}

/**
 * The number of background events that gave up after their last attempt, for the admin rail. It is the `dead` count of
 * `GET /admin/events/delivery`, and only while the status is scoped to the persistent queue (`scope: "store"`): a count
 * for this process alone cannot be lowered by a retry, so it stays 0. Without the `eventsDeliveryStatus` capability no
 * request is sent. The value is shared by every caller, and an answer is applied only when its load started after the
 * load of the answer applied last; a failed load keeps the last value and raises nothing. Every `refresh` sends its own
 * request. With polling, it loads on mount, every 30 seconds while the document is visible, and once when the document
 * becomes visible again; polling loads share one request while it runs, and the timer and the listener end with the
 * component. Polling loads are background requests, so they do not keep an idle session alive.
 */
export function useDeadLetterCount(options: DeadLetterCountOptions = {}) {
  const poll = options.poll ?? true
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const dead = useState<number>('kestrel-admin-dead-letter-count', () => 0)
  const latest = useState<number>('kestrel-admin-dead-letter-seq', () => 0)
  const applied = useState<number>('kestrel-admin-dead-letter-applied', () => 0)
  const available = computed(() => capabilities.has('eventsDeliveryStatus'))

  let timer: ReturnType<typeof setTimeout> | null = null
  let onVisibility: (() => void) | null = null
  let disposed = false
  let inFlight: Promise<void> | null = null

  function clearTimer(): void {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }

  async function load(background = false): Promise<void> {
    const seq = ++latest.value
    if (!available.value) {
      applied.value = seq
      dead.value = 0
      return
    }
    try {
      const status = await api<EventDeliveryStatus>(capabilities.route('eventsDeliveryStatus'), { background })
      if (seq < applied.value) return
      applied.value = seq
      dead.value = status.scope === 'store' ? status.dead : 0
    } catch {
      return
    }
  }

  function pollLoad(): Promise<void> {
    inFlight ??= load(true).finally(() => { inFlight = null })
    return inFlight
  }

  function schedule(): void {
    clearTimer()
    if (disposed || document.hidden) return
    timer = setTimeout(() => { void tick() }, POLL_MS)
  }

  async function tick(): Promise<void> {
    clearTimer()
    await pollLoad()
    schedule()
  }

  if (poll) {
    onMounted(() => {
      onVisibility = () => {
        if (document.hidden) clearTimer()
        else void tick()
      }
      document.addEventListener('visibilitychange', onVisibility, { passive: true })
      void tick()
    })
    onUnmounted(() => {
      disposed = true
      clearTimer()
      if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
      onVisibility = null
    })
  }

  return { count: computed(() => dead.value), refresh: () => load() }
}
