import { computed, ref } from 'vue'
import { useHeldInput } from './useHeldInput'
import { useNumberReading, type NumberInputReading } from './useNumberReading'
import { readNumberText, type NumberProblem } from '../utils/number-text'
import { useT } from '#kestrel-admin/composables/useT'

export interface NumberFieldSource {
  fieldKey: () => string | undefined
  label: () => string
  /** The field's model value; a kept text belongs to that value. */
  value: () => unknown
  /** The error the form holds for the field. */
  error?: () => string | null | undefined
}

/**
 * What a field around `KestrelUiNumberInput` needs for text that gives no number: the error and note to show, the text
 * to hand back as `rejected` and the `reading` handler. The form refuses to save while such a text is held, keeps it
 * while the field is away and leads to the field.
 */
export function useNumberField(source: NumberFieldSource) {
  const { lang } = useT()
  const reading = useNumberReading()
  const rejected = ref<string | null>(null)

  function problemOf(typed: string | null): NumberProblem {
    const read = readNumberText(typed ?? '', lang.value)
    return 'problem' in read ? read.problem : 'unreadable'
  }

  const holdInput = useHeldInput<string>(
    source.fieldKey,
    source.label,
    () => reading.messageOf(problemOf(rejected.value)),
    {
      listed: true,
      value: source.value,
      read: () => (rejected.value === null ? null : { draft: rejected.value, text: rejected.value }),
      restore: (typed) => {
        rejected.value = typed
      },
      reset: () => {
        rejected.value = null
      },
    },
  )

  function onReading(next: NumberInputReading): void {
    reading.onReading(next)
    rejected.value = next.problem === null ? null : next.text
    holdInput(next.problem !== null)
  }

  const problems: readonly NumberProblem[] = ['unreadable', 'tooLarge', 'tooPrecise']
  const error = computed(() => {
    const said = source.error?.()
    if (rejected.value !== null) return reading.error.value ?? said
    return problems.some((problem) => reading.messageOf(problem) === said) ? null : said
  })

  return { error, note: reading.note, rejected, onReading }
}
