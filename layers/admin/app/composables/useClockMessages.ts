import { computed, useId } from 'vue'
import type { HeldClock } from '../utils/date-range'
import { missingHalf, missingProblem, timeProblem } from '../utils/date-problem'
import type { DisplayText } from '../utils/display-text'
import type { MessageLine } from '../utils/message-line'
import { useT } from '#kestrel-admin/composables/useT'
import type { useTypedDate } from '#kestrel-admin/composables/useTypedDate'

export interface ClockMessagesSource {
  typed: Pick<ReturnType<typeof useTypedDate>, 'said' | 'note'>
  /** The date and the time as they stand in the field. */
  clock: () => HeldClock
  /** Whether a half that is missing is named. */
  names: () => boolean
}

/** What a date field and the time field beside it say, each at the half it is about: whether that half is wrong, the ids of the lines that describe it, and the lines for the row below both. */
export function useClockMessages({ typed, clock, names }: ClockMessagesSource) {
  const { t } = useT()
  const ids = { date: useId(), note: useId(), time: useId() }
  const missing = computed(() => (names() ? missingHalf(clock()) : null))
  const date = computed<DisplayText | null>(() =>
    missing.value === 'date' ? missingProblem('date', t) : typed.said.value,
  )
  const time = computed<DisplayText | null>(() => {
    const { rejected } = clock()
    if (rejected !== null) return timeProblem(rejected, t)
    return missing.value === 'time' ? missingProblem('time', t) : null
  })
  const lines = computed(() =>
    [
      { id: ids.date, tone: 'error', text: date.value },
      { id: ids.note, tone: 'warning', text: typed.note.value },
      { id: ids.time, tone: 'error', text: time.value },
    ].filter((line): line is MessageLine => line.text !== null),
  )

  const describing = (...of: readonly string[]) =>
    lines.value
      .filter(({ id }) => of.includes(id))
      .map(({ id }) => id)
      .join(' ') || undefined
  return {
    dateWrong: computed(() => date.value !== null),
    timeWrong: computed(() => time.value !== null),
    dateDescribedby: computed(() => describing(ids.date, ids.note)),
    timeDescribedby: computed(() => describing(ids.time)),
    lines,
  }
}
