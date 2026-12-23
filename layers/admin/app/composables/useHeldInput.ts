import { inject, onUnmounted } from 'vue'
import { editorFormContextKey, fieldScopeKey, heldRowKey } from '../utils/editor-form-context'

/**
 * Lets a field report that its screen holds input the model cannot carry, so the form refuses to save until the
 * input is complete or cleared. The returned function takes `true` while input is held and `false` when it is gone;
 * the report is withdrawn when the field unmounts.
 */
export function useHeldInput(fieldKey: () => string | undefined, label: () => string, message?: () => string): (held: boolean) => void {
  const form = inject(editorFormContextKey, null)
  const scope = inject(fieldScopeKey, null)
  const row = inject(heldRowKey, null)
  const token = Symbol('held-input')
  let reportedKey: string | null = null

  function report(held: boolean) {
    row?.(token, held)
    if (!form) return
    const key = held ? (scope ?? fieldKey()) : reportedKey
    if (!key) return
    if (message) form.markInvalid(key, token, held, label(), message())
    else form.markInvalid(key, token, held, label())
    reportedKey = held ? key : null
  }
  onUnmounted(() => report(false))
  return report
}
