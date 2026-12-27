import { nextTick, onScopeDispose, ref, watch, type Ref } from 'vue'

const sessionDialogs: (() => void)[] = []
const openedOver: (() => void)[] = []

async function raiseSessionDialogs(): Promise<void> {
  for (const raise of [...sessionDialogs]) {
    raise()
    await nextTick()
  }
}

function drop(list: (() => void)[], entry: () => void): void {
  const at = list.indexOf(entry)
  if (at >= 0) list.splice(at, 1)
}

export interface DialogLayer {
  /** How often the dialog has to be mounted anew to be the last one in the document and so lie on top. */
  layer: Readonly<Ref<number>>
  /** For a session dialog that has closed: focuses the dialog that opened while it was shown, if one is still open. */
  focusOpenedOver: () => boolean
}

/**
 * Keeps the dialogs about the session on top: each is mounted anew on every opening, and again after any other dialog
 * opens while it is shown. `focus` puts the focus into this dialog.
 */
export function useDialogLayer(open: () => boolean, session: boolean, focus: () => void): DialogLayer {
  const layer = ref(0)
  const raise = () => {
    layer.value += 1
  }
  const leave = () => {
    drop(sessionDialogs, raise)
    drop(openedOver, focus)
  }
  watch(
    open,
    (isOpen) => {
      if (!isOpen) return leave()
      if (session) {
        drop(sessionDialogs, raise)
        if (sessionDialogs.length === 0) openedOver.length = 0
        sessionDialogs.push(raise)
        raise()
      } else if (sessionDialogs.length > 0) {
        openedOver.push(focus)
        void nextTick(raiseSessionDialogs)
      }
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(leave)

  function focusOpenedOver(): boolean {
    const last = openedOver.at(-1)
    if (sessionDialogs.length > 0 || last === undefined) return false
    last()
    return true
  }

  return { layer, focusOpenedOver }
}
