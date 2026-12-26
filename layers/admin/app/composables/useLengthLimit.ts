import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { isTooLong, lengthCounter, tooLongText, type LengthKind } from '#kestrel-admin/utils/length-limits'
import { useT } from '#kestrel-admin/composables/useT'

/** What a field with a length limit is judged by. */
export interface LimitedInput {
  kind: MaybeRefOrGetter<LengthKind>
  /** The value in the form the server stores and counts. */
  value: () => string
  /** What is stored already, which the server keeps however long it is. */
  held?: () => string | undefined
}

/** Counts the value of a field as the server does and refuses one over its limit while it is typed: `counter`, `error` and `over` for its `KestrelUiField`. */
export function useLengthLimit({ kind, value, held }: LimitedInput) {
  const { t } = useT()
  const over = computed(() => isTooLong(toValue(kind), value(), held?.()))
  const counter = computed(() => lengthCounter(toValue(kind), value()))
  const error = computed(() => (over.value ? tooLongText(t, toValue(kind)) : null))
  return { counter, over, error }
}
