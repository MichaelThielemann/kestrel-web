import { dateSegments } from './date-segment'
import { isPossible, lastDayOf, readTypedDate, type TypedDate } from './date-typing'
import type { HeldClock } from './date-range'
import type { FailureParts } from './display-text'

type Translate = (key: string, params?: Record<string, unknown>) => string

const PASTED_SHOWN = 40
const EXAMPLE: TypedDate = { day: '31', month: '12', year: '2028' }

/** The typed parts as one text in the order of `locale`, with the placeholder of an empty part. */
export const typedDateText = (typed: TypedDate, locale: string, t: Translate): string =>
  dateSegments(typed, locale, t)
    .map(({ text }) => text)
    .join('')

/** Why `typed` makes no date and what to do about it; `null` when it makes one or is empty. */
export function typedDateProblem(typed: TypedDate, locale: string, t: Translate): FailureParts | null {
  const { problem } = readTypedDate(typed)
  if (problem === null) return null
  const params = { date: typedDateText(typed, locale, t), days: lastDayOf(typed), year: typed.year }
  const fix =
    problem === 'noSuchDay' && !isPossible('day', typed.day)
      ? 'datePicker.noSuchDay.fixDay'
      : `datePicker.${problem}.fix`
  return { message: t(`datePicker.${problem}`, params), fix: t(fix, params) }
}

/** Why a typed time was not taken and what to do about it. */
export const timeProblem = (rejected: string, t: Translate): FailureParts => ({
  message: t('timeInput.invalid', { text: rejected }),
  fix: t('timeInput.invalid.fix'),
})

/** Which half of a date with a time is empty, and what to do about it. */
export const missingProblem = (missing: 'date' | 'time', t: Translate): FailureParts => ({
  message: t(`datePicker.${missing}Missing`),
  fix: t(`datePicker.${missing}Missing.fix`),
})

/** Which half of a date with a time is empty while the other one is there; `null` for a pair, for nothing and for one that holds something else wrong. */
export function missingHalf({ date, typed, time, rejected }: HeldClock): 'date' | 'time' | null {
  if (typed || rejected !== null || !date === !time) return null
  return date ? 'time' : 'date'
}

/** The one thing that keeps `held` from being a value, the date before the time, and what to do about it; `null` when nothing does. */
export function clockProblem(
  held: HeldClock,
  precision: 'date' | 'datetime' | 'time',
  locale: string,
  t: Translate,
): FailureParts | null {
  const typed = held.typed ? typedDateProblem(held.typed, locale, t) : null
  if (typed || precision === 'date') return typed
  if (held.rejected !== null) return timeProblem(held.rejected, t)
  const missing = precision === 'time' ? null : missingHalf(held)
  return missing && missingProblem(missing, t)
}

/** That a pasted text was not taken as a date, and a form that is, with a time behind it where the field is `timed`. */
export function pasteProblem(pasted: string, timed: boolean, locale: string, t: Translate): FailureParts {
  const line = pasted.replace(/\s+/g, ' ')
  const text = line.length > PASTED_SHOWN ? `${line.slice(0, PASTED_SHOWN)}…` : line
  return {
    message: t('datePicker.notPasted', { text }),
    fix: t(timed ? 'datePicker.notPasted.fixTimed' : 'datePicker.notPasted.fix', {
      local: typedDateText(EXAMPLE, locale, t),
      iso: `${EXAMPLE.year}-${EXAMPLE.month}-${EXAMPLE.day}`,
    }),
  }
}
