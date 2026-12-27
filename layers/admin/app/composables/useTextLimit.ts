import { computed, ref, watch } from 'vue'
import { textLength } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import { overLength } from '#kestrel-admin/utils/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { formatCount } from '../utils/count-format'
import { spokenText } from '../utils/display-text'
import { fieldText, validationText } from '../utils/validation-text'

/** The count of `text` against its longest length `max`: `counter` for the head of the field, `warning` while the text is longer, and `spoken`, which says that warning once when the text passes the bound. */
export function useTextLimit(text: () => string | null | undefined, max: () => number | undefined, name: () => string) {
  const { t, lang } = useT()
  const counter = computed(() =>
    max() === undefined
      ? undefined
      : `${formatCount(textLength(text() ?? ''), lang.value)} / ${formatCount(max() ?? 0, lang.value)}`,
  )
  const warning = computed(() => {
    const problem = overLength(text() ?? '', max())
    return problem ? validationText(t, lang.value, problem) : undefined
  })
  const over = computed(() => warning.value !== undefined)
  const spoken = ref('')
  watch(over, (now) => {
    spoken.value = now ? `${name()}: ${spokenText(fieldText(t, warning.value) ?? '')}` : ''
  })
  return { counter, warning, over, spoken }
}
