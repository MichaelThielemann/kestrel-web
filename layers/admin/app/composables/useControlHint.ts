import { computed, ref, watch } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { controlHintText, hintedCharacters, lineBreakText, withoutHinted } from '../utils/control-hint'
import { pluralRule } from '../utils/validation-text'
import { stackTexts, type DisplayText } from '../utils/display-text'
import { useHintRemoval } from './useHintRemoval'

/** The text of a field that may hold control characters, and how to write it back without them. */
export interface CleanableText {
  value: string | null | undefined
  multiline?: boolean
  /** `false` for rich text, whose characters have no place to count. */
  counted?: boolean
  disabled?: boolean
  write: (value: string) => void
}

/**
 * The hint at a field about control characters stored as typed, and about a line break a field of one line holds: `text` is the hint or `null`, `removable` whether it offers a
 * removal and `label` what that button says, `beside` puts the hint under another warning of the field, `remove` takes the characters out and moves the focus to the field `id` where the button
 * held it, and `said` announces that.
 */
export function useControlHint(source: () => CleanableText | undefined) {
  const { t, lang } = useT()
  const said = ref('')
  const text = computed(() => {
    const held = source()
    if (!held) return null
    const multiline = held.multiline ?? false
    const parts = [
      multiline ? null : lineBreakText(t, held.value),
      controlHintText(t, lang.value, held.value, { multiline, counted: held.counted ?? true }),
    ].filter((part) => part !== null)
    return parts.length ? stackTexts(parts) : null
  })
  watch(text, (next) => {
    if (next !== null) said.value = ''
  })
  const removable = computed(() => {
    const held = source()
    return hintedCharacters(held?.value ?? '').length > 0
  })
  const label = computed(() => {
    const held = source()
    return t(`hint.controlRemove_${pluralRule(lang.value, hintedCharacters(held?.value ?? '').length)}`)
  })
  const removal = useHintRemoval((message) => {
    said.value = message
  })

  function beside(other: DisplayText | null | undefined): DisplayText | null | undefined {
    if (!text.value) return other
    return other ? stackTexts([other, text.value]) : text.value
  }

  function remove(id: string): void {
    const held = source()
    if (!held?.value) return
    const cleaned = withoutHinted(held.value)
    removal(
      t('hint.controlCharacters'),
      () => held.write(cleaned),
      () => document.getElementById(id),
    )
  }

  return { text, removable, label, beside, remove, said }
}
