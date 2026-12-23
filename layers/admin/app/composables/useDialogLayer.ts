import { nextTick, onScopeDispose, ref, watch, type Ref } from 'vue'

const sessionDialogs: (() => void)[] = []

async function raiseSessionDialogs(): Promise<void> {
  for (const raise of [...sessionDialogs]) {
    raise()
    await nextTick()
  }
}

/**
 * Counts how often a dialog has to be mounted anew to be the last one in the document and so lie on top: a dialog about
 * the session on every opening, and again after any other dialog opens while it is shown.
 */
export function useDialogLayer(open: () => boolean, session: boolean): Readonly<Ref<number>> {
  const layer = ref(0)
  const raise = () => { layer.value += 1 }
  const leave = () => {
    const at = sessionDialogs.indexOf(raise)
    if (at >= 0) sessionDialogs.splice(at, 1)
  }
  watch(open, (isOpen) => {
    if (!isOpen) leave()
    else if (session) {
      leave()
      sessionDialogs.push(raise)
      raise()
    }
    else if (sessionDialogs.length > 0) void nextTick(raiseSessionDialogs)
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(leave)
  return layer
}
