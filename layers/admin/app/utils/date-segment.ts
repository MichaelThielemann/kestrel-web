import { isDatePart, isPossible, type DatePart, type TypedDate } from './date-typing'

type Translate = (key: string) => string

/** A piece of a date field as it is shown: a part to type into, or the text between two parts. */
export interface DateSegment {
  part: DatePart | 'literal'
  text: string
  empty: boolean
}

const LAYOUT_DATE = new Date(Date.UTC(2000, 0, 1))

/** The text of a typed part: day and month padded to two digits (`1` reads `01`), the year as typed. */
export function segmentText(part: DatePart, typed: string): string {
  return part !== 'year' && /^[1-9]$/.test(typed) ? `0${typed}` : typed
}

/** The pieces of a date field in the order of `locale`, an empty part with its placeholder. */
export function dateSegments(typed: TypedDate, locale: string, t: Translate): DateSegment[] {
  const layout = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(LAYOUT_DATE)
  return layout.map(({ type, value }) => {
    if (!isDatePart(type)) return { part: 'literal', text: value, empty: false }
    const empty = typed[type] === ''
    return { part: type, text: empty ? t(`datePicker.placeholder_${type}`) : segmentText(type, typed[type]), empty }
  })
}

/** The attributes that name a date part in the admin's language and tell what it holds: a month by its name, an empty part as empty. `data-date-part` names the piece for the typing and the styles. */
export function segmentAttributes(
  part: DateSegment['part'],
  typed: TypedDate,
  locale: string,
  t: Translate,
): Record<string, unknown> {
  if (part === 'literal') return { 'data-date-part': part }
  const value = Number(typed[part])
  const possible = isPossible(part, typed[part])
  const month =
    part === 'month' && possible
      ? ` - ${new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, value - 1, 1))}`
      : ''
  return {
    'data-date-part': part,
    'aria-label': t(`datePicker.segment_${part}`),
    'aria-valuemin': 1,
    'aria-valuemax': part === 'day' ? 31 : part === 'month' ? 12 : 9999,
    'aria-valuenow': possible ? value : undefined,
    'aria-valuetext': typed[part] === '' ? t('datePicker.empty') : `${value}${month}`,
    'data-placeholder': typed[part] === '' ? '' : undefined,
  }
}
