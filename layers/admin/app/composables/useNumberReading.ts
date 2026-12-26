import { computed, shallowRef } from 'vue'
import type { DisplayText } from '../utils/display-text'
import type { NumberProblem } from '../utils/number-text'
import { useT } from '#kestrel-admin/composables/useT'

/** What a number input holds: why its text gives no number, whether that is to be said already, and how a text was read. */
export interface NumberInputReading {
  problem: NumberProblem | null
  shown: boolean
  text: string
  readAs: string | null
}

/** The error and the note a field shows for what its number input reports with `reading`. */
export function useNumberReading() {
  const { t } = useT()
  const reading = shallowRef<NumberInputReading>({ problem: null, shown: false, text: '', readAs: null })
  const messageOf = (problem: NumberProblem) => t(`numberInput.${problem}`)
  const error = computed<DisplayText | null>(() => {
    const { problem, shown } = reading.value
    return problem && shown ? { message: messageOf(problem), fix: t(`numberInput.${problem}.fix`) } : null
  })
  const note = computed(() => (reading.value.readAs === null ? null : t('numberInput.readAs', { value: reading.value.readAs })))
  const onReading = (next: NumberInputReading) => { reading.value = next }
  return { error, note, onReading, messageOf }
}
