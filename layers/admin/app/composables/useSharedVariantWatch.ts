import { onUnmounted, shallowReactive, shallowRef, type ShallowRef } from 'vue'
import { onAccountReset } from '../utils/account-state'
import type { MediaItem } from '#kestrel-admin/types/api'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import type { VariantTrackCallbacks, VariantWatchEntry } from './useVariantWatch'

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000]
const STEADY_POLL_MS = 10000
const STALL_AFTER_MS = 10 * 60 * 1000

type FetchItems = (id: string) => Promise<MediaItem[]> | null

interface Subscription {
  callbacks: VariantTrackCallbacks
  waiting: boolean
}

interface Poller {
  entry: ShallowRef<VariantWatchEntry | undefined>
  stalled: ShallowRef<boolean>
  subscriptions: Set<Subscription>
  fetchItems: FetchItems
  active: boolean
  inFlight: boolean
  restart: boolean
  step: number
  lastChangeAt: number
  timer: ReturnType<typeof setTimeout> | null
  onVisible: (() => void) | null
}

/** Options for {@link useSharedVariantWatch}'s `subscribe`. */
export interface SharedVariantSubscribeOptions {
  /** A new render was started for the image: drop the last answer, and any answer still on its way, and ask again at once. */
  fresh?: boolean
}

const pollers = shallowReactive(new Map<string, Poller>())

function clearTimer(poller: Poller): void {
  if (poller.timer !== null) {
    clearTimeout(poller.timer)
    poller.timer = null
  }
}

function stop(poller: Poller): void {
  poller.active = false
  poller.restart = false
  clearTimer(poller)
  if (poller.onVisible) {
    document.removeEventListener('visibilitychange', poller.onVisible)
    poller.onVisible = null
  }
  for (const subscription of poller.subscriptions) subscription.waiting = false
}

onAccountReset(() => {
  for (const poller of pollers.values()) stop(poller)
  pollers.clear()
})

function schedule(id: string, poller: Poller, ms: number): void {
  clearTimer(poller)
  if (!poller.active || poller.inFlight || document.hidden) return
  poller.timer = setTimeout(() => {
    void poll(id, poller)
  }, ms)
}

function nextDelay(poller: Poller): number {
  const delay = BACKOFF_STEPS_MS[poller.step] ?? STEADY_POLL_MS
  if (poller.step < BACKOFF_STEPS_MS.length) poller.step++
  return delay
}

function settle(poller: Poller, item: MediaItem): void {
  const waiting = [...poller.subscriptions].filter((s) => s.waiting)
  stop(poller)
  const failed = item.variantCounts.error + item.variantCounts.failed > 0
  for (const subscription of waiting) {
    if (failed) subscription.callbacks.onFailed?.()
    else subscription.callbacks.onReady?.()
  }
}

async function poll(id: string, poller: Poller): Promise<void> {
  poller.timer = null
  if (!poller.active) return
  const request = poller.fetchItems(id)
  if (!request) return
  poller.inFlight = true
  let items: MediaItem[] | null = null
  let unauthorized = false
  try {
    items = await request
  } catch (e) {
    unauthorized = apiErrorStatus(e) === 401
  } finally {
    poller.inFlight = false
  }
  if (!poller.active) return
  if (unauthorized) {
    stop(poller)
    return
  }
  if (poller.restart) {
    poller.restart = false
    schedule(id, poller, 0)
    return
  }
  const item = items?.find((candidate) => candidate.id === id)
  if (item) {
    const previous = poller.entry.value
    if (
      !previous ||
      previous.variantCounts.pending !== item.variantCounts.pending ||
      previous.available !== item.available
    ) {
      poller.step = 0
      poller.lastChangeAt = Date.now()
    }
    poller.entry.value = { variants: item.variants, variantCounts: item.variantCounts, available: item.available }
    if (item.available !== false && item.variantCounts.pending === 0) {
      settle(poller, item)
      return
    }
  }
  if (Date.now() - poller.lastChangeAt > STALL_AFTER_MS) {
    poller.stalled.value = true
    stop(poller)
    return
  }
  schedule(id, poller, nextDelay(poller))
}

function start(id: string, poller: Poller, fresh: boolean): void {
  poller.stalled.value = false
  poller.step = 0
  poller.lastChangeAt = Date.now()
  if (fresh) poller.entry.value = undefined
  if (!poller.active) {
    poller.active = true
    poller.onVisible = () => {
      if (!document.hidden) schedule(id, poller, 0)
    }
    document.addEventListener('visibilitychange', poller.onVisible, { passive: true })
  }
  if (poller.inFlight) {
    if (fresh) poller.restart = true
    return
  }
  schedule(id, poller, 0)
}

function attach(id: string, fetchItems: FetchItems): Poller {
  const existing = pollers.get(id)
  if (existing) {
    existing.fetchItems = fetchItems
    return existing
  }
  const poller: Poller = {
    entry: shallowRef(undefined),
    stalled: shallowRef(false),
    subscriptions: new Set(),
    fetchItems,
    active: false,
    inFlight: false,
    restart: false,
    step: 0,
    lastChangeAt: Date.now(),
    timer: null,
    onVisible: null,
  }
  pollers.set(id, poller)
  return poller
}

function detach(id: string, subscription: Subscription): void {
  const poller = pollers.get(id)
  if (!poller) return
  poller.subscriptions.delete(subscription)
  if (poller.subscriptions.size === 0) {
    stop(poller)
    pollers.delete(id)
  } else if (![...poller.subscriptions].some((s) => s.waiting)) {
    stop(poller)
  }
}

/**
 * Follows the variants of single images until they are rendered, sharing one poller per image id between every
 * component that follows it. Each `subscribe` holds one reference until `release` or unmount; the poller asks
 * `listMedia` for its id alone, stops once no subscriber waits for it, and is dropped with its last reference.
 * On the server nothing is followed.
 */
export function useSharedVariantWatch() {
  const own = new Map<string, Subscription>()
  if (!import.meta.client) {
    return {
      subscribe: (_id: string, _callbacks: VariantTrackCallbacks, _options?: SharedVariantSubscribeOptions) => {},
      release: (_id: string) => {},
      entryFor: (_id: string): VariantWatchEntry | undefined => undefined,
      isStalled: (_id: string) => false,
    }
  }

  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { has } = useFeatures()
  const { primary } = useContentLocales()

  const fetchItems: FetchItems = (id) => {
    if (!capabilities.has('listMedia')) return null
    return api<{ items: MediaItem[] }>(capabilities.route('listMedia'), {
      query: { ids: id, locale: primary.value },
      background: true,
    }).then((page) => page.items)
  }

  function subscribe(id: string, callbacks: VariantTrackCallbacks, options: SharedVariantSubscribeOptions = {}): void {
    if (!has('images')) return
    const poller = attach(id, fetchItems)
    const subscription = own.get(id) ?? { callbacks, waiting: false }
    subscription.callbacks = callbacks
    own.set(id, subscription)
    poller.subscriptions.add(subscription)
    if (subscription.waiting && poller.active && !options.fresh) return
    subscription.waiting = true
    start(id, poller, options.fresh === true)
  }

  function release(id: string): void {
    const subscription = own.get(id)
    if (!subscription) return
    own.delete(id)
    detach(id, subscription)
  }

  function entryFor(id: string): VariantWatchEntry | undefined {
    return pollers.get(id)?.entry.value
  }

  function isStalled(id: string): boolean {
    return pollers.get(id)?.stalled.value === true
  }

  onUnmounted(() => {
    for (const [id, subscription] of own) detach(id, subscription)
    own.clear()
  })

  return { subscribe, release, entryFor, isStalled }
}
