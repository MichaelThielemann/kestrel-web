import { computed, ref, shallowRef, watch } from 'vue'
import type { DateValue } from '@internationalized/date'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '../utils/display-text'
import { pasteProblem, typedDateProblem, typedDateText } from '../utils/date-problem'
import { partsOfDate, readTypedDate, type TypedDate } from '../utils/date-typing'
import { focusStays } from '../utils/focus-stays'

export interface TypedDateSource {
  /** The date of the value. */
  date: () => DateValue | undefined
  /** Makes `date` the value's date. */
  take: (date: DateValue | undefined) => void
  locale: () => string
  /** Whether a time belongs to the date. */
  timed: () => boolean
  /** Whether a problem is said before the field is left. */
  reveal?: () => boolean
  /** Parts that made no date when the field was last shown. */
  held?: TypedDate | null
}

/**
 * The parts typed into a date field beside the date of its value. Parts that make no date stay as they were typed, the
 * value keeps the date it had before the field was entered, and `said` names cause and fix from the moment the field is
 * left until the parts make a date. `note` says that a pasted text was not taken, until the next input.
 */
export function useTypedDate(source: TypedDateSource) {
  const { t } = useT()
  const parts = shallowRef<TypedDate>(source.held ?? partsOfDate(source.date()))
  const problem = computed(() => typedDateProblem(parts.value, source.locale(), t))
  const left = ref(source.held != null)
  const said = computed<DisplayText | null>(() => (left.value || source.reveal?.() === true ? problem.value : null))
  const refused = ref<string | null>(null)
  const note = computed<DisplayText | null>(() =>
    refused.value === null ? null : pasteProblem(refused.value, source.timed(), source.locale(), t),
  )

  const keyOf = (date: DateValue | undefined) => date?.toString()
  let before = source.date()
  let own = keyOf(before)
  let inside = false

  function show(date: DateValue | undefined): void {
    before = date
    parts.value = partsOfDate(date)
    left.value = false
    refused.value = null
  }

  watch(
    () => keyOf(source.date()),
    (key) => {
      if (key === own) return
      own = key
      show(source.date())
    },
  )

  function type(next: TypedDate): void {
    parts.value = next
    refused.value = null
    const reading = readTypedDate(next)
    if (reading.problem === null) left.value = false
    const date = reading.problem === null ? reading.date : before
    if (keyOf(date) === keyOf(source.date())) return
    own = keyOf(date)
    source.take(date)
  }

  function onFocusin(): void {
    if (!inside && problem.value === null) before = source.date()
    inside = true
  }

  function onFocusout(event: FocusEvent): void {
    if (focusStays(event)) return
    inside = false
    left.value = problem.value !== null
  }

  const text = computed(() => (problem.value ? typedDateText(parts.value, source.locale(), t) : null))

  return {
    parts,
    problem,
    said,
    note,
    text,
    type,
    refuse: (pasted: string) => {
      refused.value = pasted
    },
    show,
    reset: () => show(source.date()),
    onFocusin,
    onFocusout,
  }
}
