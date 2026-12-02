import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ACTIVITY_EVENTS, ACTIVITY_SIGNAL_MS, isSessionTimes, sessionActivityOf, warningLeadSeconds, type SessionTimes } from '../utils/idle-session'
import { apiErrorStatus } from './useApi'
import { hasUnsavedChanges } from './useUnsavedGuard'

/** `active` while the session is not about to end, `warning` while the warning is due, `expired` once the idle limit ended it. */
export type IdleSessionState = 'active' | 'warning' | 'expired'

/**
 * Follows the idle limit of the caller's session when the preset routes `sessionTimes`, which it does only with
 * `session.idleTimeoutSeconds`; otherwise it sends nothing. It reads the session times on mount and, while the
 * activity setting is `interaction`, again at most once a minute when a person types, points, scrolls, touches or
 * moves the focus, which counts as activity on the server. Shortly before the limit it checks the times as a
 * background request, so another tab's activity moves the warning on, and only then opens it. `extend` counts as
 * activity. Once the limit has passed, a background check answers 401: without unsaved changes the admin client
 * then signs out to the login page; with them the state is `expired` and `noticeOpen` shows the notice, while the
 * input stays on the page. A later check that finds a live session again, after signing in in another tab, follows
 * it again. Listeners and timers end with the component.
 */
export function useIdleSession() {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const activity = sessionActivityOf(useRuntimeConfig().public.kestrelSessionActivity)
  const available = computed(() => capabilities.has('sessionTimes'))

  const state = ref<IdleSessionState>('active')
  const idleTimeoutSeconds = ref<number | null>(null)
  const endsAt = ref<number | null>(null)
  const now = ref(Date.now())
  const noticeOpen = ref(false)

  let timer: ReturnType<typeof setTimeout> | null = null
  let ticker: ReturnType<typeof setInterval> | null = null
  let lastSignalAt = 0
  let disposed = false
  let stopAvailable: (() => void) | null = null

  const secondsLeft = computed(() => (endsAt.value === null ? 0 : Math.max(0, Math.ceil((endsAt.value - now.value) / 1000))))

  function clearTimers(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (ticker !== null) clearInterval(ticker)
    ticker = null
  }

  async function readTimes(background: boolean): Promise<SessionTimes | 'ended' | null> {
    try {
      const answer = await api<unknown>(capabilities.route('sessionTimes'), { background })
      return isSessionTimes(answer) ? answer : null
    } catch (e) {
      return apiErrorStatus(e) === 401 ? 'ended' : null
    }
  }

  function at(ms: number, run: () => void): void {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => { timer = null; run() }, Math.max(0, ms - Date.now()))
  }

  function expire(): void {
    clearTimers()
    endsAt.value = null
    state.value = 'expired'
    noticeOpen.value = hasUnsavedChanges()
  }

  function lead(): number {
    return warningLeadSeconds(idleTimeoutSeconds.value ?? 0) * 1000
  }

  function apply(times: SessionTimes | 'ended' | null): boolean {
    if (disposed) return false
    if (times === 'ended') { expire(); return false }
    if (times === null) return false
    if (times.idleTimeoutSeconds === null || times.idleRemainingSeconds === null) {
      clearTimers()
      endsAt.value = null
      idleTimeoutSeconds.value = null
      state.value = 'active'
      return false
    }
    idleTimeoutSeconds.value = times.idleTimeoutSeconds
    noticeOpen.value = false
    now.value = Date.now()
    endsAt.value = now.value + times.idleRemainingSeconds * 1000
    return true
  }

  function follow(): void {
    if (endsAt.value === null) return
    if (endsAt.value - Date.now() > lead()) {
      if (ticker !== null) clearInterval(ticker)
      ticker = null
      state.value = 'active'
      at(endsAt.value - lead(), () => { void beforeWarning() })
      return
    }
    state.value = 'warning'
    ticker ??= setInterval(() => { now.value = Date.now() }, 1000)
    at(endsAt.value, () => { void atEnd() })
  }

  async function beforeWarning(): Promise<void> {
    if (apply(await readTimes(true))) follow()
  }

  async function atEnd(): Promise<void> {
    const times = await readTimes(true)
    if (disposed) return
    if (times !== null && times !== 'ended' && times.idleRemainingSeconds === 0) { at(Date.now() + 1500, () => { void atEnd() }); return }
    if (apply(times)) follow()
    else if (times === null) at(Date.now() + 5000, () => { void atEnd() })
  }

  async function signal(): Promise<void> {
    lastSignalAt = Date.now()
    if (apply(await readTimes(false))) follow()
  }

  function onActivity(): void {
    if (activity !== 'interaction' || state.value !== 'active' || endsAt.value === null) return
    if (Date.now() - lastSignalAt < ACTIVITY_SIGNAL_MS) return
    void signal()
  }

  async function recheck(): Promise<void> {
    if (document.hidden || !available.value) return
    if (state.value === 'expired') {
      const times = await readTimes(true)
      if (times !== null && times !== 'ended' && apply(times)) follow()
      return
    }
    if (endsAt.value !== null && apply(await readTimes(true))) follow()
  }

  function onVisible(): void { void recheck() }

  onMounted(() => {
    if (!import.meta.client) return
    for (const type of ACTIVITY_EVENTS) document.addEventListener(type, onActivity, { passive: true, capture: true })
    document.addEventListener('visibilitychange', onVisible, { passive: true })
    window.addEventListener('focus', onVisible, { passive: true })
    stopAvailable = watch(available, (yes) => {
      if (yes) void signal()
      else { clearTimers(); endsAt.value = null; state.value = 'active' }
    }, { immediate: true })
  })

  onUnmounted(() => {
    disposed = true
    clearTimers()
    stopAvailable?.()
    stopAvailable = null
    if (!import.meta.client) return
    for (const type of ACTIVITY_EVENTS) document.removeEventListener(type, onActivity, { capture: true })
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', onVisible)
  })

  return {
    state: computed(() => state.value),
    secondsLeft,
    idleTimeoutSeconds: computed(() => idleTimeoutSeconds.value),
    noticeOpen: computed(() => (state.value === 'warning' || (state.value === 'expired' && noticeOpen.value))),
    extend: signal,
    /** Hides the notice of an ended session; the state stays `expired` until a check finds a live session. */
    dismiss: () => { noticeOpen.value = false },
  }
}
