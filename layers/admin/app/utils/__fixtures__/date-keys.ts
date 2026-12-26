type Part = 'day' | 'month' | 'year'
type Digits = Record<Part, string>

const SIZE: Record<Part, number> = { day: 2, month: 2, year: 4 }
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function largest(part: Part, { month, year }: Digits): number {
  if (part !== 'day') return part === 'month' ? 12 : 9999
  const days = month.length <= 2 ? DAYS[Number(month) - 1] : undefined
  if (days !== 28) return days ?? 31
  const y = year.length > 4 ? 0 : Number(year)
  return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28
}

/** What must stand in a date field after a sequence of keys, written down apart from the field: `order` is that of its parts, `start` what they hold at first; a time follows the date with `timed`. */
export function dateKeys(order: readonly Part[], start: Digits, today: Digits, timed: boolean) {
  const held = { ...start }
  let at: Part | undefined
  let follows = false
  let touched = false

  function enter(part: Part | undefined): void {
    at = part
    follows = false
    touched = false
  }

  function step(part: Part, by: number): string {
    const now = Number(held[part].slice(0, SIZE[part]))
    if (now === 0) return today[part]
    const last = largest(part, held)
    const next = now > last ? last : now + by === 0 ? last : now + by > last ? 1 : now + by
    return part === 'year' ? String(next).padStart(4, '0') : String(next)
  }

  function press(key: string): void {
    if (at === undefined) return
    const next = order[order.indexOf(at) + 1]
    if (/^\d$/.test(key)) {
      held[at] = follows ? held[at] + key : key
      follows = true
      touched = true
      if (held[at].length === SIZE[at] && next) enter(next)
    } else if (key === 'Backspace') {
      held[at] = held[at].slice(0, -1)
      follows = true
      touched = true
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      held[at] = step(at, key === 'ArrowUp' ? 1 : -1)
      follows = false
      touched = true
    } else if ('.-/, '.includes(key) && touched && (next || (timed && ', '.includes(key)))) enter(next)
  }

  const shown = () => (['day', 'month', 'year'] as const).map((part) => (part !== 'year' && /^[1-9]$/.test(held[part]) ? `0${held[part]}` : held[part]))
  return { enter, press, shown, at: () => at }
}
