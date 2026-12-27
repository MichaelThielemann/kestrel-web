/** How often an open view asks or tells the server about presence. */
export const PRESENCE_TOUCH_MS = 30_000

/** How long after the last input or click presence is still followed. */
export const PRESENCE_IDLE_MS = 5 * 60_000

/** How long after a sign of life the server still names a person, and so the longest a name is shown unconfirmed. */
export const PRESENCE_EXPIRY_MS = 90_000

/** The wait after the shown rows changed or the view is back, so that a burst of changes is asked once. */
export const PRESENCE_SETTLE_MS = 250

/** The events that count as activity. */
export const PRESENCE_ACTIVITY_EVENTS = ['input', 'pointerdown', 'keydown'] as const

/** Whether presence is followed right now: the tab is visible and there was activity within {@link PRESENCE_IDLE_MS}. */
export function presenceActive(lastActivity: number): boolean {
  return !document.hidden && Date.now() - lastActivity < PRESENCE_IDLE_MS
}

/** The names of an answered list, without anything that is no name. */
export function presenceNames(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((name): name is string => typeof name === 'string' && name.trim() !== '')
    : []
}
