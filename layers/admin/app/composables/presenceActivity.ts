/** How often an open view asks or tells the server about presence. */
export const PRESENCE_TOUCH_MS = 30_000

/** How long after the last input or click presence is still followed. */
export const PRESENCE_IDLE_MS = 5 * 60_000

/** The events that count as activity. */
export const PRESENCE_ACTIVITY_EVENTS = ['input', 'pointerdown', 'keydown'] as const

/** Whether presence is followed right now: the tab is visible and there was activity within {@link PRESENCE_IDLE_MS}. */
export function presenceActive(lastActivity: number): boolean {
  return !document.hidden && Date.now() - lastActivity < PRESENCE_IDLE_MS
}

/** The names of an answered list, without anything that is no name. */
export function presenceNames(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : []
}
