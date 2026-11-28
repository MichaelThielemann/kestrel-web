import { getCurrentInstance, onUnmounted, ref } from 'vue'
import type { DeliveryEntry, PublishStatusEntry } from '#kestrel-admin/types/api'
import { deliveryFailedText, RETRY_TOAST_MS } from '../actions/steps/delivery'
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
}

const POLL_MS = [1000, 2000, 4000, 8000, 15_000] as const
const GIVE_UP_AFTER_MS = 120_000

function sameEntry(a: DeliveryEntry | null, b: DeliveryEntry | null): boolean {
  return a?.state === b?.state && a?.publishedAt === b?.publishedAt
}

export function useEditFormDelivery(opts: UseEditFormDeliveryOptions) {
  const { deps, collection, id } = opts
  const { api, capabilities } = deps
  const pollMs = opts.pollMs ?? POLL_MS
  const giveUpAfterMs = opts.giveUpAfterMs ?? GIVE_UP_AFTER_MS

  const delivery = ref<DeliveryEntry[] | null>(null)
  const deliveryLoading = ref(false)
  const deliveryPending = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null
  let follow = 0

  async function fetchDelivery(quiet: boolean): Promise<void> {
    if (id === 'new' || !capabilities.hasVerb(collection, 'publishStatus')) return
    if (!quiet) deliveryLoading.value = true
    try {
      delivery.value = await api<PublishStatusEntry[]>(capabilities.verbRoute(collection, 'publishStatus', { id }))
    } catch {
      if (!quiet) delivery.value = null
    } finally {
      if (!quiet) deliveryLoading.value = false
    }
  }

  const loadDelivery = (): Promise<void> => fetchDelivery(false)

  const deliveryEntry = (): DeliveryEntry | null => delivery.value?.find((entry) => entry.locale === (opts.locale?.() ?? '')) ?? null

  function stopFollowing(): void {
    follow += 1
    if (timer !== null) clearTimeout(timer)
    timer = null
    deliveryPending.value = false
  }

  function trackDelivery(before: DeliveryEntry | null, queued: boolean): void {
    stopFollowing()
    if (!queued) return
    const current = deliveryEntry()
    if (!sameEntry(before, current)) {
      if (current?.state === 'error') deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
      return
    }
    deliveryPending.value = true
    const mine = follow
    const startedAt = Date.now()
    let step = 0
    const next = (): void => {
      const wait = pollMs[Math.min(step, pollMs.length - 1)] ?? 1000
      step += 1
      timer = setTimeout(() => {
        timer = null
        void check()
      }, wait)
    }
    const check = async (): Promise<void> => {
      await fetchDelivery(true)
      if (mine !== follow) return
      const entry = deliveryEntry()
      if (!sameEntry(before, entry) || entry?.staleFailed === true) {
        deliveryPending.value = false
        if (entry?.state === 'error' || entry?.staleFailed === true) deps.toast.error(deliveryFailedText(deps.t), RETRY_TOAST_MS)
        return
      }
      if (Date.now() - startedAt >= giveUpAfterMs) {
        deliveryPending.value = false
        return
      }
      next()
    }
    next()
  }

  if (getCurrentInstance() !== null) onUnmounted(stopFollowing)

  return { delivery, deliveryLoading, deliveryPending, loadDelivery, deliveryEntry, trackDelivery }
}
