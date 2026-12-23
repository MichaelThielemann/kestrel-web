import { onMounted, onUnmounted } from 'vue'

export interface UseHistoryShortcutsOptions {
  enabled: () => boolean
  undo: () => void
  redo: () => void
  /** Whether the next step, forward for a redo, changes what the panel marked `data-history-panel={panel}` shows. */
  reaches: (panel: string, forward: boolean) => boolean
}

const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'])

/** Whether a key event belongs to a field that keeps its own undo history: a text input, a textarea or rich text. */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)
}

function dialogOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null
}

/**
 * Binds Ctrl/Cmd+Z, Ctrl/Cmd+Y and Shift+Ctrl/Cmd+Z to the page history, except inside a text field that has been typed
 * in, which has a history of its own, and while a dialog is open.
 */
export function useHistoryShortcuts(opts: UseHistoryShortcutsOptions) {
  const typed = new WeakSet<EventTarget>()
  function onInput(e: Event) {
    if (e.target) typed.add(e.target)
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey) || e.altKey) return
    const k = e.key.toLowerCase()
    const isRedo = k === 'y' || (k === 'z' && e.shiftKey)
    const isUndo = k === 'z' && !e.shiftKey
    if (!isUndo && !isRedo) return
    const field = isTextEditingTarget(e.target) && e.target instanceof Element ? e.target : null
    if ((field && typed.has(field)) || dialogOpen() || !opts.enabled()) return
    const panel = field?.closest('[data-history-panel]')?.getAttribute('data-history-panel')
    if (field && panel === undefined) return
    e.preventDefault()
    if (typeof panel === 'string' && !opts.reaches(panel, isRedo)) return
    if (isRedo) opts.redo()
    else opts.undo()
  }

  onMounted(() => {
    window.addEventListener('input', onInput, true)
    window.addEventListener('keydown', onKeydown)
  })
  onUnmounted(() => {
    window.removeEventListener('input', onInput, true)
    window.removeEventListener('keydown', onKeydown)
  })
}
