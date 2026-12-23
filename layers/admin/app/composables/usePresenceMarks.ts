import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from '../utils/capabilities'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSigningOut } from '#kestrel-admin/composables/useAuth'
import { PRESENCE_PEEK_BATCH } from '#kestrel-core/app/utils/presence-peek'
import { PRESENCE_ACTIVITY_EVENTS, PRESENCE_TOUCH_MS, presenceActive, presenceNames } from './presenceActivity'

const MAX_ID_LENGTH = 200
const FINAL_STATUSES = new Set([401, 403, 404])

export interface PresenceTarget {
  collection: string
  /** The records a view shows; absent for the single document of a single collection. */
  ids?: readonly string[]
}

export interface PresenceMarksOptions {
  api?: ApiClient
  capabilities?: Pick<CapabilityResolver, 'hasVerb' | 'verbRoute'>
  signingOut?: () => boolean
}

const keyOf = (collection: string, id: string): string => JSON.stringify([collection, id])

function askable(id: string): boolean {
  return id !== 'new' && id !== '' && id.trim() === id && !id.includes(',') && id.length <= MAX_ID_LENGTH
}

/**
 * Who has the entries a view shows open, from the `peekPresence` verb of each collection, for the marks in lists. It
 * asks in the background when the shown rows change and every 30 seconds, only while the tab is visible and there was
 * input in the last five minutes; otherwise, and when a request fails, the names are forgotten. A 401, 403 or 404 ends
 * it for good. A collection without the verb, because the option is off or the account may not write it, is not asked.
 */
export function usePresenceMarks(targets: () => readonly PresenceTarget[], options: PresenceMarksOptions = {}) {
  const api = options.api ?? useAdminApi()
  const capabilities = options.capabilities ?? useCapabilities()
  const signingOutState = options.signingOut ? null : useSigningOut()
  const signingOut = options.signingOut ?? ((): boolean => signingOutState?.value === true)
  const names = shallowRef<ReadonlyMap<string, string[]>>(new Map())
  const enabled = (collection: string): boolean => capabilities.hasVerb(collection, 'peekPresence')
  const asked = computed(() => targets()
    .filter((target) => enabled(target.collection))
    .map((target) => ({ collection: target.collection, ids: target.ids === undefined ? undefined : [...new Set(target.ids.filter(askable))] }))
    .filter((target) => target.ids === undefined || target.ids.length > 0))

  let timer: ReturnType<typeof setTimeout> | null = null
  let lastActivity = Date.now()
  let round = 0
  let stopped = false
  let disposed = false
  let stopWatch: (() => void) | null = null

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function forget(): void {
    round++
    if (names.value.size > 0) names.value = new Map()
  }

  async function namesIn(collection: string, ids: string[] | undefined): Promise<[string, string[]][]> {
    const batches = ids === undefined ? [undefined] : Array.from({ length: Math.ceil(ids.length / PRESENCE_PEEK_BATCH) }, (_, i) => ids.slice(i * PRESENCE_PEEK_BATCH, (i + 1) * PRESENCE_PEEK_BATCH))
    try {
      const answers = await Promise.all(batches.map(async (batch) => {
        const answer = await api<unknown>(capabilities.verbRoute(collection, 'peekPresence'), { background: true, ...(batch === undefined ? {} : { query: { ids: batch.join(',') } }) })
        const present: unknown = typeof answer === 'object' && answer !== null ? Reflect.get(answer, 'present') : null
        return (batch ?? ['']).map((id): [string, string[]] => [keyOf(collection, id), typeof present === 'object' && present !== null ? presenceNames(Reflect.get(present, id)) : []])
      }))
      return answers.flat()
    } catch (e) {
      if (FINAL_STATUSES.has(apiErrorStatus(e))) stopped = true
      return []
    }
  }

  async function ask(): Promise<void> {
    clearTimer()
    if (stopped || disposed || signingOut() || asked.value.length === 0) return
    if (!presenceActive(lastActivity)) {
      forget()
      return
    }
    const current = ++round
    const found = await Promise.all(asked.value.map((target) => namesIn(target.collection, target.ids)))
    if (current !== round || disposed) return
    names.value = stopped ? new Map() : new Map(found.flat())
    if (!stopped) timer = setTimeout(() => { void ask() }, PRESENCE_TOUCH_MS)
  }

  function onActivity(): void {
    const resumed = !presenceActive(lastActivity)
    lastActivity = Date.now()
    if (resumed && !document.hidden) void ask()
  }

  function onVisibility(): void {
    if (document.hidden) {
      clearTimer()
      forget()
    } else void ask()
  }

  onMounted(() => {
    for (const type of PRESENCE_ACTIVITY_EVENTS) document.addEventListener(type, onActivity, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    stopWatch = watch(() => JSON.stringify(asked.value), () => {
      round++
      void ask()
    }, { immediate: true })
  })

  onUnmounted(() => {
    disposed = true
    clearTimer()
    stopWatch?.()
    stopWatch = null
    for (const type of PRESENCE_ACTIVITY_EVENTS) document.removeEventListener(type, onActivity, { capture: true })
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    enabled,
    of: (collection: string, id = ''): string[] => names.value.get(keyOf(collection, id)) ?? [],
  }
}
