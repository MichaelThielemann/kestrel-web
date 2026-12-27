import { ref, shallowRef, useTemplateRef } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { clockProblem } from '../utils/date-problem'
import type { HeldClock } from '../utils/date-range'

export interface HeldDateSource<D> {
  fieldKey: () => string | undefined
  label: () => string
  /** The field's model value; what is held belongs to that value. */
  value: () => unknown
  precision: () => 'date' | 'datetime' | 'time'
  /** The dates of a draft, in the order their problems are named. */
  clocks: (draft: D) => readonly HeldClock[]
}

/**
 * What a field around a date picker, its `picker` template ref, needs for input that makes no value: the draft to hand
 * back as `held`, whether there is such input and the `incomplete` handler. The form refuses to save while input is
 * held, names it with the statement the picker shows, keeps it while the field is away and leads to the field.
 */
export function useHeldDate<D>(source: HeldDateSource<D>) {
  const { t, lang } = useT()
  const picker = useTemplateRef<{ held: () => { draft: D; text: string } | null; reset: () => void }>('picker')
  const held = shallowRef<D | null>(null)
  const incomplete = ref(false)
  let cause = ''
  const holdInput = useHeldInput<D>(source.fieldKey, source.label, () => cause, {
    listed: true,
    value: source.value,
    read: () => picker.value?.held() ?? null,
    restore: (draft) => {
      held.value = draft
      incomplete.value = true
      cause =
        source
          .clocks(draft)
          .map((clock) => clockProblem(clock, source.precision(), lang.value, t)?.message)
          .find(Boolean) ?? ''
    },
    reset: () => {
      picker.value?.reset()
      held.value = null
      incomplete.value = false
    },
  })

  function onIncomplete(value: boolean, why = ''): void {
    incomplete.value = value
    cause = why
    holdInput(value)
  }

  return { held, incomplete, onIncomplete }
}
