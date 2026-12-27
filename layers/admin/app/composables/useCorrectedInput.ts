import { computed, onUnmounted, ref, shallowRef, watch, type Ref } from 'vue'
import type { CorrectedValue } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { useT } from '#kestrel-admin/composables/useT'
import { correctionText, type CorrectedKind } from '../utils/corrections'
import { usePointerRelease } from './usePointerRelease'

/** How a field corrects what was typed into it. */
export interface CorrectedInput {
  /** The function the server applies to the value. */
  correct: (value: string) => CorrectedValue
  kind?: CorrectedKind | (() => CorrectedKind)
  /** The value the form was opened with, which stays as it is. */
  stored?: () => string
}

/**
 * Corrects the value of a field the way the server does, once the field is left: put `leave` on its `change` event and
 * `note` on its `KestrelUiField`. `settle` does the same for a form that is submitted, and answers what was changed for
 * its success message where the field has not shown it before: the browser reports the change right before the submit, and the form then closes. A value nobody changed stays.
 */
export function useCorrectedInput(value: Ref<string>, { correct, kind, stored }: CorrectedInput) {
  const { t, lang } = useT()
  const afterRelease = usePointerRelease()
  const said = shallowRef<{ given: string; corrected: CorrectedValue } | null>(null)
  const shown = ref(false)
  let seen = false
  let painted: ReturnType<typeof setTimeout> | undefined

  const text = computed(() =>
    said.value === null
      ? null
      : correctionText(t, lang.value, said.value.corrected, {
          ...(kind === undefined ? {} : { kind: typeof kind === 'function' ? kind() : kind }),
          given: said.value.given,
          stored: said.value.corrected.value,
        }),
  )
  const note = computed(() => (shown.value ? text.value : null))

  function clear() {
    said.value = null
    shown.value = false
    seen = false
    clearTimeout(painted)
  }

  function show() {
    shown.value = said.value !== null
    clearTimeout(painted)
    painted = setTimeout(() => {
      seen = shown.value
    }, 0)
  }

  function apply() {
    const given = value.value
    if (given === stored?.()) return
    const corrected = correct(given)
    if (corrected.changes.length === 0) return
    said.value = { given, corrected }
    value.value = corrected.value
  }

  function leave() {
    apply()
    afterRelease(show)
  }

  function settle(): string | undefined {
    const told = seen && value.value === said.value?.corrected.value
    apply()
    show()
    return told ? undefined : (text.value ?? undefined)
  }

  const stop = watch(value, (next) => {
    if (next !== said.value?.corrected.value) clear()
  })
  onUnmounted(() => {
    stop()
    clearTimeout(painted)
  })

  return { note, leave, settle, clear }
}
