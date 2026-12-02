import { getCurrentInstance, onUnmounted, ref } from 'vue'
import type { PublishStatusEntry } from '#kestrel-admin/types/api'
import { deliveryFailedText, overdueText, RETRY_TOAST_MS } from '../actions/steps/delivery'
import type { ActionDeps } from '../actions/types'

export interface UseEditFormDeliveryOptions {
  deps: ActionDeps
  collection: string
  id: string
  /** The locale being edited; its entry is the one `trackDelivery` watches. */
  locale?: () => string
  /** Pauses between reloads while a delivery is followed; the last one repeats until `giveUpAfterMs`. */
  pollMs?: readonly number[]
  giveUpAfterMs?: number
  /** The pause between checks once a delivery is overdue. */
  overduePollMs?: number
}

const POLL_MS = [1000, 2000, 4000, 8000, 15_000] as const
const GIVE_UP_AFTER_MS = 120_000
const OVERDUE_POLL_MS = 60_000

/** What the editor shows of a page's delivery: waiting for the queue, or waiting longer than the editor follows it. */
export type DeliveryWait = 'pending' | 'overdue' | null

function sameEntry(a: PublishStatusEntry | null, b: PublishStatusEntry | null): boolean {
  return a?.state === b?.state && a?.publishedAt === b?.publishedAt && a?.updatedAt === b?.updatedAt && a?.error === b?.error
}

export function useEditFormDelivery(opts: UseEditFormDeliveryOptions) {
  const { deps, collection, id } = opts
  const { api, capabilities } = deps
  const pollMs = opts.pollMs ?? POLL_MS
  const giveUpAfterMs = opts.giveUpAfterMs ?? GIVE_UP_AFTER_MS
  const overduePollMs = opts.overduePollMs ?? OVERDUE_POLL_MS

  const delivery = ref<PublishStatusEntry[] | null>(null)
  const deliveryLoading = ref(false)
  const deliveryWait = ref<DeliveryWait>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let follow = 0
  let fetches = 0
  let announced: unknown = null
  let settledEarly = false
  let onVisible: (() => void) | null = null

  async function fetchDelivery(quiet: boolean): Promise<void> {
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    const mine = ++fetches
    if (!quiet) deliveryLoading.value = true
    try {
      const answer = await api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }), { background: quiet })
      if (mine === fetches) delivery.value = answer
    } catch {
      if (!quiet && mine === fetches) delivery.value = null
    } finally {
      if (mine === fetches) deliveryLoading.value = false
    }
  }

  const loadDelivery = (): Promise<void> => fetchDelivery(false)

  const deliveryEntry = (): PublishStatusEntry | null => delivery.value?.find((entry) => entry.locale === (opts.locale?.() ?? '')) ?? null

  function takeDownAnnouncement(): void {
    if (typeof announced === 'number') deps.toast.dismiss?.(announced)
    announced = null
  }

  function stopFollowing(): void {
    follow += 1
    if (timer !== null) clearTimeout(timer)
    timer = null
    deliveryWait.value = null
    settledEarly = false
    if (onVisible !== null) document.removeEventListener('visibilitychange', onVisible)
    onVisible = null
    takeDownAnnouncement()
  }

  function noteDeliveryToast(toastId: unknown): void {
    if (settledEarly) {
      announced = toastId
      takeDownAnnouncement()
    } else if (deliveryWait.value !== null) announced = toastId
  }

  function trackDelivery(before: PublishStatusEntry | null, queued: boolean): void {
    stopFollowing()
    if (!queued) return
    const current = deliveryEntry()
    if (!sameEntry(before, current)) {
      settledEarly = true
      if (current?.state === 'error') deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
      return
    }
    deliveryWait.value = 'pending'
    const mine = follow
    const startedAt = Date.now()
    let step = 0
    const schedule = (wait: number): void => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        void check()
      }, wait)
    }
    const next = (): void => {
      const wait = pollMs[Math.min(step, pollMs.length - 1)] ?? 1000
      step += 1
      schedule(wait)
    }
    const check = async (): Promise<void> => {
      await fetchDelivery(true)
      if (mine !== follow) return
      const entry = deliveryEntry()
      if (!sameEntry(before, entry) || entry?.staleFailed === true) {
        const failed = entry?.state === 'error' || entry?.staleFailed === true
        stopFollowing()
        if (failed) deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
        return
      }
      if (deliveryWait.value === 'overdue') {
        schedule(overduePollMs)
        return
      }
      if (Date.now() - startedAt >= giveUpAfterMs) {
        deliveryWait.value = 'overdue'
        takeDownAnnouncement()
        deps.toast.info(overdueText(deps.t), RETRY_TOAST_MS)
        if (typeof document !== 'undefined') {
          onVisible = () => {
            if (document.visibilityState === 'visible') schedule(0)
          }
          document.addEventListener('visibilitychange', onVisible, { passive: true })
        }
        schedule(overduePollMs)
        return
      }
      next()
    }
    next()
  }

  if (getCurrentInstance() !== null) onUnmounted(stopFollowing)

  return { delivery, deliveryLoading, deliveryWait, loadDelivery, deliveryEntry, trackDelivery, noteDeliveryToast }
}
