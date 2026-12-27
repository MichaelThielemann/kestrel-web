/** What keeps an idle session alive in the admin: any human input (`interaction`), or only requests the admin sends anyway (`requests`). */
export type SessionActivity = 'interaction' | 'requests'

/** The seconds left, the idle limit and the seconds until it ends the session, as `authn.loadSession` answers them. */
export interface SessionTimes {
  remainingSeconds: number
  idleTimeoutSeconds: number | null
  idleRemainingSeconds: number | null
}

/** The least time between two activity signals; the server stores the last request at most as often. */
export const ACTIVITY_SIGNAL_MS = 60_000

/** The DOM events that count as a person using the admin. */
export const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart', 'focusin'] as const

/** How long before the idle limit ends the session the warning opens: two minutes, or a third of a shorter limit. */
export function warningLeadSeconds(idleTimeoutSeconds: number): number {
  return Math.min(120, Math.floor(idleTimeoutSeconds / 3))
}

/** Reads the activity setting of the runtime config; anything but `requests` counts human input. */
export function sessionActivityOf(value: unknown): SessionActivity {
  return value === 'requests' ? 'requests' : 'interaction'
}

/** Whether a value is the answer of `authn.loadSession`. */
export function isSessionTimes(value: unknown): value is SessionTimes {
  if (typeof value !== 'object' || value === null) return false
  const remaining: unknown = Reflect.get(value, 'remainingSeconds')
  const limit: unknown = Reflect.get(value, 'idleTimeoutSeconds')
  const idle: unknown = Reflect.get(value, 'idleRemainingSeconds')
  return (
    typeof remaining === 'number' &&
    (limit === null || typeof limit === 'number') &&
    (idle === null || typeof idle === 'number')
  )
}

/** `m:ss` for a countdown of whole seconds. */
export function countdownText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The minutes the sign-in page's `idle` query names, or `null` when it is missing or is not a plausible idle limit. */
export function idleNoteMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) return null
  const minutes = Number(value)
  return minutes >= 1 && minutes <= 1440 ? minutes : null
}

/** The idle limit in whole minutes, at least one, as the dialog and the sign-in page name it. */
export function idleMinutes(idleTimeoutSeconds: number): number {
  return Math.max(1, Math.round(idleTimeoutSeconds / 60))
}
