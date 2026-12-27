import { inject, onBeforeUnmount, onUnmounted } from 'vue'
import { editorFormContextKey, fieldScopeKey, heldRowKey } from '../utils/editor-form-context'
import { rowPathKey } from '../utils/row-memory'
import { boundaryCast } from '#kestrel/cast'

/** How the screen of a field keeps what it holds while the field is away. */
export interface HeldDraft<D> {
  /** The field's model value; a draft belongs to that value and is dropped for another one. */
  value: () => unknown
  /**
   * What the screen holds now and that input as text, `null` when it holds nothing. `loss` says what leaving would
   * lose; input `untilSaved` is reset once a save has gone through.
   */
  read: () => { draft: D; text: string; loss?: string; untilSaved?: boolean } | null
  /** Takes a draft back into the screen's state; it runs while the field is set up. */
  restore: (draft: D) => void
  /** Shows the model value again, dropping what the screen holds. */
  reset: () => void
  /** Whether the notice of a refused save names the place of such a field and leads to it. */
  listed?: boolean
  /** A save goes through while the field holds this input, which is only kept for the field to show it again. */
  passes?: boolean
}

/**
 * Lets a field report that its screen holds input the model cannot carry, so the form refuses to save until the
 * input is complete or cleared, unless the draft `passes`. The returned function takes `true` while input is held and `false` when it is gone;
 * the report is withdrawn when the field unmounts. With a `draft` the form keeps the input of a field that unmounts
 * and hands it back when the field is shown again.
 */
export function useHeldInput<D>(
  fieldKey: () => string | undefined,
  label: () => string,
  message?: () => string,
  draft?: HeldDraft<D>,
): (held: boolean) => void {
  const form = inject(editorFormContextKey, null)
  const scope = inject(fieldScopeKey, null)
  const row = inject(heldRowKey, null)
  const own = fieldKey()
  const path = draft && own !== undefined ? `${inject(rowPathKey, null) ?? scope ?? ''}/${own}` : null
  const token = Symbol('held-input')
  const stamp = () => JSON.stringify(draft?.value() ?? null)
  let reportedKey: string | null = null

  function note(held: boolean) {
    form?.kept?.note(
      token,
      held && draft
        ? {
            label: label(),
            text: () => draft.read()?.text ?? '',
            reset: () => {
              draft.reset()
              report(false)
            },
            loss: () => draft.read()?.loss,
            untilSaved: () => draft.read()?.untilSaved === true,
          }
        : null,
    )
  }

  function report(held: boolean) {
    if (draft?.passes) {
      reportedKey = held ? (scope ?? fieldKey() ?? null) : null
      note(held)
      return
    }
    row?.(token, held)
    if (!form) return
    const key = held ? (scope ?? fieldKey()) : reportedKey
    if (!key) return
    const said = message?.()
    if (draft?.listed && path !== null) form.markInvalid(key, token, held, label(), said, path)
    else if (said) form.markInvalid(key, token, held, label(), said)
    else form.markInvalid(key, token, held, label())
    reportedKey = held ? key : null
    note(held)
  }
  onBeforeUnmount(() => {
    const held = draft && reportedKey !== null ? draft.read() : null
    if (held && path !== null && reportedKey !== null)
      form?.kept?.keep(path, {
        key: reportedKey,
        label: label(),
        message: message?.(),
        ...(draft?.listed ? { place: path } : {}),
        stamp: stamp(),
        ...(draft?.passes ? { passes: true } : {}),
        ...held,
      })
  })
  onUnmounted(() => report(false))

  if (draft && path !== null)
    form?.kept?.take(path, stamp(), (taken) => {
      draft.restore(boundaryCast<D>(taken, 'host'))
      report(true)
    })
  return report
}
