import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { fieldCell, leftField, type LeftField } from '../utils/field-leave'

/**
 * Calls `left` with each field of `form` the focus has left, and returns the listener for its `focusout`. What `left`
 * shows may move the page, so a field left by pressing the mouse button counts only once the click has reached its
 * target. A focus that goes nowhere, as from a button that disappears when it is pressed, has left the field only if it
 * is not back in it right after.
 */
export function useFieldLeave(
  form: Readonly<Ref<HTMLElement | null>>,
  left: (field: LeftField) => void,
): (event: FocusEvent) => void {
  let pressed = false
  let waiting: { field: LeftField; cell: HTMLElement | null }[] = []
  let timer: ReturnType<typeof setTimeout> | undefined

  function tellWaiting() {
    const due = waiting
    waiting = []
    for (const { field, cell } of due) if (!cell?.contains(document.activeElement)) left(field)
  }

  function tellLater() {
    clearTimeout(timer)
    timer = setTimeout(tellWaiting)
  }

  const onPress = (event: MouseEvent) => {
    pressed = event.button === 0
  }
  function onRelease() {
    pressed = false
    if (waiting.length) tellLater()
  }

  onMounted(() => {
    window.addEventListener('mousedown', onPress, true)
    window.addEventListener('mouseup', onRelease, true)
    window.addEventListener('dragend', onRelease, true)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('mousedown', onPress, true)
    window.removeEventListener('mouseup', onRelease, true)
    window.removeEventListener('dragend', onRelease, true)
    clearTimeout(timer)
  })

  return (event) => {
    const field = form.value && leftField(event, form.value)
    if (!field || !form.value) return
    if (event.relatedTarget && !pressed) return left(field)
    waiting.push({ field, cell: fieldCell(event.target, form.value) })
    if (!pressed) tellLater()
  }
}
