import { computed, ref } from 'vue'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'

/** The field of a code that proves a sign-in or a set-up: `read` gives the code as it is sent, and `submit` sends it unless it is over the limit, where the focus goes to the field. The counter shows only then. */
export function useLoginCode(read: (typed: string) => string, send: (code: string) => void) {
  const code = ref('')
  const { field, focus } = useFieldFocus()
  const { over, counter: count, error } = useLengthLimit({ kind: 'code', value: () => read(code.value) })
  const counter = computed(() => (over.value ? count.value : undefined))

  function submit() {
    if (over.value) focus()
    else send(read(code.value))
  }

  return { code, field, error, counter, submit }
}
