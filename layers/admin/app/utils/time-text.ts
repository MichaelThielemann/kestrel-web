const pad = (n: number) => String(n).padStart(2, '0')

/** Reads a typed time (`9`, `930`, `9:30`, `09.30`, `14:30`) as `HH:MM`; `null` for an empty text, `undefined` when the text is no time of day. */
export function parseTimeText(text: string): string | null | undefined {
  const trimmed = text.trim()
  if (!trimmed) return null
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(trimmed)
  if (!match) return undefined
  const hour = Number(match[1])
  const minute = Number(match[2] ?? '0')
  if (hour > 23 || minute > 59) return undefined
  return `${pad(hour)}:${pad(minute)}`
}

/** The `HH:MM` part of a model time such as `09:30` or `09:30:00`, or an empty text. */
export function timeTextOf(value: string | null | undefined): string {
  return value && /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : ''
}

/** Every time of day from `00:00` in steps of `stepMinutes`, as `HH:MM`. */
export function timeSlots(stepMinutes: number): string[] {
  const step = Number.isInteger(stepMinutes) && stepMinutes > 0 && stepMinutes <= 720 ? stepMinutes : 30
  const slots: string[] = []
  for (let m = 0; m < 24 * 60; m += step) slots.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`)
  return slots
}
