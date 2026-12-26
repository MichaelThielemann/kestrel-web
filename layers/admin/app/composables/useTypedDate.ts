import { computed, ref, shallowRef, watch } from 'vue'
import type { DateValue } from '@internationalized/date'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText, FailureParts } from '../utils/display-text'
import { dateSegments } from '../utils/date-segment'
import { lastDayOf, partsOfDate, readTypedDate, type TypedDate } from '../utils/date-typing'
import { focusStays } from '../utils/focus-stays'

export interface TypedDateSource {
  /** The date of the value. */
  date: () => DateValue | undefined
  /** Makes `date` the value's date. */
  take: (date: DateValue | undefined) => void
  locale: () => string
  /** Whether a problem is said before the field is left. */
  reveal?: () => boolean
  /** Parts that made no date when the field was last shown. */
  held?: TypedDate | null
}

const typedDateText = (typed: TypedDate, locale: string, t: (key: string) => string): string => dateSegments(typed, locale, t).map(({ text }) => text).join('')

/** Why `typed` makes no date and what to do about it; `null` when it makes one or is empty. */
export function typedDateProblem(typed: TypedDate, locale: string, t: (key: string, params?: Record<string, unknown>) => string): FailureParts | null {
  const { problem } = readTypedDate(typed)
  if (problem === null) return null
  const params = problem === 'noSuchDay' ? { date: typedDateText(typed, locale, t), days: lastDayOf(typed) } : {}
  return { message: t(`datePicker.${problem}`, params), fix: t(`datePicker.${problem}.fix`, params) }
}

/**
 * The parts typed into a date field beside the date of its value. Parts that make no date stay as they were typed, the
 * value keeps the date it had before the field was entered, and `said` names cause and fix once the field is left.
 */
export function useTypedDate(source: TypedDateSource) {
  const { t } = useT()
  const parts = shallowRef<TypedDate>(source.held ?? partsOfDate(source.date()))
  const problem = computed(() => typedDateProblem(parts.value, source.locale(), t))
  const left = ref(source.held != null)
  const said = computed<DisplayText | null>(() => (left.value || source.reveal?.() === true ? problem.value : null))

  const keyOf = (date: DateValue | undefined) => date?.toString()
  let before = source.date()
  let own = keyOf(before)
  let inside = false

  function show(date: DateValue | undefined): void {
    before = date
    parts.value = partsOfDate(date)
    left.value = false
  }

  watch(() => keyOf(source.date()), (key) => {
    if (key === own) return
    own = key
    show(source.date())
  })

  function type(next: TypedDate): void {
    parts.value = next
    const reading = readTypedDate(next)
    const date = reading.problem === null ? reading.date : before
    if (keyOf(date) === keyOf(source.date())) return
    own = keyOf(date)
    source.take(date)
  }

  function onFocusin(): void {
    if (!inside && problem.value === null) before = source.date()
    inside = true
    left.value = false
  }

  function onFocusout(event: FocusEvent): void {
    if (focusStays(event)) return
    inside = false
    left.value = true
  }

  const text = computed(() => (problem.value ? typedDateText(parts.value, source.locale(), t) : null))

  return { parts, problem, said, text, type, show, reset: () => show(source.date()), onFocusin, onFocusout }
}
