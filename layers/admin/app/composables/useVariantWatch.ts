import { computed, onUnmounted, ref } from 'vue'
import type { MediaItem, MediaVariant, MediaVariantCounts } from '#kestrel-admin/types/api'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'

export interface VariantWatchEntry {
  variants: readonly MediaVariant[]
  variantCounts: MediaVariantCounts
  available?: boolean
}

export interface VariantTrackCallbacks {
  onReady?: () => void
  onFailed?: () => void
}

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000]
const STEADY_POLL_MS = 10000
const STALL_AFTER_MS = 10 * 60 * 1000
const MAX_IDS_PER_CALL = 200

export function useVariantWatch() {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { has } = useFeatures()
  const { primary } = useContentLocales()

  const results = ref<Map<string, VariantWatchEntry>>(new Map())
  const stalled = ref<Set<string>>(new Set())
  const tracked = ref<Set<string>>(new Set())
  const hasPending = computed(() => tracked.value.size > 0)
  const callbacks = new Map<string, VariantTrackCallbacks>()

  let step = 0
  let lastChangeAt = Date.now()
  let timer: ReturnType<typeof setTimeout> | null = null
  let visibilityHandler: (() => void) | null = null
  let disposed = false
  let paused = false
  let listGeneration = 0

  function nextDelay(): number {
    const delay = BACKOFF_STEPS_MS[step] ?? STEADY_POLL_MS
    if (step < BACKOFF_STEPS_MS.length) step++
    return delay
  }

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function schedule(ms: number) {
    clearTimer()
    if (disposed || paused) return
    if (tracked.value.size === 0) return
    if (import.meta.client && document.hidden) return
    timer = setTimeout(() => {
      void poll()
    }, ms)
  }

  async function poll(): Promise<void> {
    if (paused || tracked.value.size === 0) return
    if (!capabilities.has('listMedia')) return
    const ids = [...tracked.value].slice(0, MAX_IDS_PER_CALL)
    const askedAt = listGeneration
    try {
      const page = await api<{ items: MediaItem[] }>(capabilities.route('listMedia'), {
        query: { ids: ids.join(','), locale: primary.value },
        background: true,
      })
      if (disposed) return
      let changed = false
      let ignored = false
      for (const item of page.items) {
        const settled = item.available !== false && item.variantCounts.pending === 0
        if (!tracked.value.has(item.id)) continue
        if (settled && askedAt !== listGeneration) {
          ignored = true
          continue
        }
        const previous = results.value.get(item.id)
        if (
          !previous ||
          previous.variantCounts.pending !== item.variantCounts.pending ||
          previous.available !== item.available
        )
          changed = true
        results.value.set(item.id, {
          variants: item.variants,
          variantCounts: item.variantCounts,
          available: item.available,
        })
        if (settled) finish(item.id, item.variantCounts)
      }
      if (changed) {
        step = 0
        lastChangeAt = Date.now()
      }
      if (ignored) {
        step = 0
        schedule(0)
        return
      }
    } catch (e) {
      if (disposed) return
      if (apiErrorStatus(e) === 401) {
        tracked.value.clear()
        return
      }
    }
    if (tracked.value.size > 0 && Date.now() - lastChangeAt > STALL_AFTER_MS) {
      for (const id of tracked.value) stalled.value.add(id)
      tracked.value.clear()
      return
    }
    schedule(nextDelay())
  }

  function finish(id: string, counts: MediaVariantCounts) {
    tracked.value.delete(id)
    const cbs = callbacks.get(id)
    callbacks.delete(id)
    if (counts.error + counts.failed > 0) cbs?.onFailed?.()
    else cbs?.onReady?.()
  }

  function settle(id: string, entry: VariantWatchEntry) {
    const followed = tracked.value.has(id) || callbacks.has(id)
    if (followed || results.value.has(id)) results.value.set(id, entry)
    stalled.value.delete(id)
    if (followed) finish(id, entry.variantCounts)
  }

  function outdate() {
    listGeneration++
  }

  function isAwaited(id: string): boolean {
    return callbacks.has(id)
  }

  function track(id: string, cbs?: VariantTrackCallbacks) {
    if (!has('images')) return
    stalled.value.delete(id)
    if (cbs) callbacks.set(id, cbs)
    const resume = paused
    paused = false
    if (tracked.value.has(id) && !resume) return
    tracked.value.add(id)
    step = 0
    lastChangeAt = Date.now()
    schedule(0)
  }

  function pause() {
    paused = true
    clearTimer()
  }

  function release(id: string) {
    tracked.value.delete(id)
    callbacks.delete(id)
    stalled.value.delete(id)
    if (tracked.value.size === 0) pause()
  }

  function entryFor(id: string): VariantWatchEntry | undefined {
    return results.value.get(id)
  }

  function isStalled(id: string): boolean {
    return stalled.value.has(id)
  }

  if (import.meta.client) {
    visibilityHandler = () => {
      if (!document.hidden) schedule(0)
    }
    document.addEventListener('visibilitychange', visibilityHandler, { passive: true })
  }

  onUnmounted(() => {
    disposed = true
    clearTimer()
    callbacks.clear()
    if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler)
  })

  return { track, settle, outdate, isAwaited, pause, release, entryFor, isStalled, hasPending, results, stalled }
}
