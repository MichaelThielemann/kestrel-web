import { computed, onMounted, onScopeDispose, onUnmounted, ref, toValue, watch } from 'vue'
import type { MaybeRefOrGetter, Ref } from 'vue'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from '../utils/capabilities'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSigningOut } from '#kestrel-admin/composables/useAuth'

/** How often an open editor tells the server it is still there. */
export const PRESENCE_TOUCH_MS = 30_000

/** How long after the last input or click in the editor it keeps telling the server so. */
export const PRESENCE_IDLE_MS = 5 * 60_000

const ACTIVITY_EVENTS = ['input', 'pointerdown', 'keydown'] as const
const FINAL_STATUSES = new Set([401, 403, 404])
const pendingLeaves = new Map<string, Promise<void>>()
const live = new Set<{ key: () => string, holds: () => boolean }>()

export interface PresenceOptions {
  collection: string
  /** The record's id, none for a single collection; `'new'`, a record not created yet, has no presence. */
  id?: MaybeRefOrGetter<string | undefined>
  /** The element whose input, clicks and key presses count as activity in the editor. */
  root: Ref<HTMLElement | null>
  api?: ApiClient
  capabilities?: Pick<CapabilityResolver, 'hasVerb' | 'verbRoute'>
  /** Whether a sign-out is under way; it leaves every record itself, and a request after it would ask to sign in again. */
  signingOut?: () => boolean
}

function namesOf(answer: unknown): string[] {
  if (typeof answer !== 'object' || answer === null) return []
  const present: unknown = Reflect.get(answer, 'present')
  return Array.isArray(present) ? present.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : []
}

/**
 * Who else has the record open, from the `presence` verbs of the collection. While the tab is visible and the editor
 * saw an input, a click or a key press in the last five minutes (opening it counts as one), it touches the record
 * every 30 seconds in the background and keeps the names the server answers; otherwise it stops and forgets them
 * until the next activity, which touches at once. A 401, 403 or 404 ends it for good. Unmounting or closing the tab
 * leaves the record, unless a sign-out is under way; unmounting while another editor of this tab holds the same record,
 * as when a language switch mounts the new page before the old one goes, sends no leave. Without the verbs it sends
 * nothing and `present` stays empty.
 */
export function usePresence(options: PresenceOptions) {
  const api = options.api ?? useAdminApi()
  const capabilities = options.capabilities ?? useCapabilities()
  const signingOutState = options.signingOut ? null : useSigningOut()
  const signingOut = options.signingOut ?? ((): boolean => signingOutState?.value === true)
  const present = ref<string[]>([])
  const params = (): Record<string, string> => {
    const id = toValue(options.id)
    return id === undefined ? {} : { id }
  }
  const leaveKey = (): string => JSON.stringify([options.collection, toValue(options.id) ?? null])
  const enabled = computed(() => toValue(options.id) !== 'new' && capabilities.hasVerb(options.collection, 'presence'))

  let timer: ReturnType<typeof setTimeout> | null = null
  let lastActivity = Date.now()
  let inFlight = false
  let stopped = false
  let disposed = false
  let entered = false
  let listened: HTMLElement | null = null
  let stopWatch: (() => void) | null = null

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function active(): boolean {
    return !document.hidden && Date.now() - lastActivity < PRESENCE_IDLE_MS
  }

  function schedule(): void {
    clearTimer()
    if (stopped || disposed || !active()) return
    timer = setTimeout(() => { void touch() }, PRESENCE_TOUCH_MS)
  }

  async function touch(): Promise<void> {
    clearTimer()
    if (stopped || disposed || inFlight || !enabled.value || signingOut()) return
    if (!active()) {
      present.value = []
      return
    }
    inFlight = true
    try {
      await pendingLeaves.get(leaveKey())
      if (stopped || disposed || signingOut()) return
      entered = true
      const answer = await api<unknown>(capabilities.verbRoute(options.collection, 'presence', params()), { background: true })
      if (!disposed) present.value = namesOf(answer)
    } catch (e) {
      if (FINAL_STATUSES.has(apiErrorStatus(e))) {
        stopped = true
        present.value = []
      }
    } finally {
      inFlight = false
    }
    schedule()
  }

  function onActivity(): void {
    const resumed = !active()
    lastActivity = Date.now()
    if (resumed && !document.hidden) void touch()
  }

  function onVisibility(): void {
    if (document.hidden) clearTimer()
    else void touch()
  }

  const self = {
    key: leaveKey,
    holds: (): boolean => !disposed && !stopped && enabled.value,
  }
  live.add(self)
  onScopeDispose(() => { live.delete(self) })

  function heldElsewhere(key: string): boolean {
    return [...live].some((other) => other !== self && other.holds() && other.key() === key)
  }

  function leave(keepalive: boolean): void {
    if (!entered || stopped || signingOut() || !capabilities.hasVerb(options.collection, 'leavePresence')) return
    entered = false
    const key = leaveKey()
    if (!keepalive && heldElsewhere(key)) return
    const sent = api(capabilities.verbRoute(options.collection, 'leavePresence', params()), { background: true, ...(keepalive ? { keepalive } : {}) })
      .then(() => undefined, () => undefined)
      .finally(() => {
        if (pendingLeaves.get(key) === sent) pendingLeaves.delete(key)
      })
    pendingLeaves.set(key, sent)
  }

  function onPagehide(): void {
    clearTimer()
    leave(true)
  }

  onMounted(() => {
    listened = options.root.value
    for (const type of ACTIVITY_EVENTS) listened?.addEventListener(type, onActivity, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    window.addEventListener('pagehide', onPagehide, { passive: true })
    stopWatch = watch(enabled, (on) => {
      if (on) void touch()
      else {
        clearTimer()
        present.value = []
      }
    })
    void touch()
  })

  onUnmounted(() => {
    disposed = true
    clearTimer()
    stopWatch?.()
    stopWatch = null
    for (const type of ACTIVITY_EVENTS) listened?.removeEventListener(type, onActivity, { capture: true })
    listened = null
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', onPagehide)
    live.delete(self)
    leave(false)
  })

  return { present, enabled }
}
