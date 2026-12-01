import { nextTick, ref } from 'vue'

/**
 * A template ref for a component and a `focus()` that moves keyboard focus to the `selector` element
 * inside it, or to the component's root when that matches, once the pending render has happened. The
 * default selector is the text control of a `KestrelUiField`.
 */
export function useFieldFocus(selector = 'input') {
  const field = ref<{ $el?: Element } | null>(null)
  function focus(): void {
    void nextTick(() => {
      const root = field.value?.$el
      const control = root?.matches(selector) ? root : root?.querySelector(selector)
      if (control instanceof HTMLElement) control.focus()
    })
  }
  return { field, focus }
}
