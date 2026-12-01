import { nextTick, ref } from 'vue'

/**
 * A template ref for a `KestrelUiField` and a `focus()` that moves keyboard focus to the control inside it once
 * the pending render, for example the one that shows the field's error, has happened.
 */
export function useFieldFocus() {
  const field = ref<{ $el?: Element } | null>(null)
  function focus(): void {
    void nextTick(() => {
      const control = field.value?.$el?.querySelector('input')
      if (control instanceof HTMLElement) control.focus()
    })
  }
  return { field, focus }
}
