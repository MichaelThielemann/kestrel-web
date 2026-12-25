import { reactive } from 'vue'
import { isSilent, technicalOf, type DisplayText } from '../utils/display-text'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

/** A button inside the toast; running it dismisses the toast. */
export interface ToastAction { label: string; run: () => void }

export interface Toast { id: number; type: ToastType; message: DisplayText; action?: ToastAction }

/** Options for `push`; a bare number as the third argument is the timeout. */
export interface ToastOptions {
  /** Milliseconds until the toast leaves; 0 keeps it until dismissed. */
  timeout?: number
  action?: ToastAction
  /** Heard once when the toast leaves, however it does. */
  onClose?: () => void
}

/** Why a toast's timeout is held: the pointer rests on it, or focus is inside it. */
export type ToastHold = 'hover' | 'focus'

interface Timer { handle: ReturnType<typeof setTimeout> | null; remaining: number; startedAt: number; holds: Set<ToastHold> }

/** The toast queue: at most `limit` toasts, a toast with an action is evicted only when every toast carries one, a held toast does not time out, and one that carries a folded text of the server stays until it is closed. */
export function createToastStore(opts: { limit?: number; defaultTimeout?: number } = {}) {
  const limit = opts.limit ?? 4
  const defaultTimeout = opts.defaultTimeout ?? 4000
  const items = reactive<Toast[]>([])
  const timers = new Map<number, Timer>()
  const closing = new Map<number, () => void>()
  let seq = 0

  function closed(id: number): void {
    const onClose = closing.get(id)
    closing.delete(id)
    onClose?.()
  }

  function stopTimer(id: number): void {
    const timer = timers.get(id)
    if (timer?.handle) clearTimeout(timer.handle)
    timers.delete(id)
  }

  function startTimer(id: number, timer: Timer): void {
    timer.startedAt = Date.now()
    timer.handle = setTimeout(() => dismiss(id), timer.remaining)
  }

  function dismiss(id: number): void {
    stopTimer(id)
    const i = items.findIndex((t) => t.id === id)
    if (i !== -1) items.splice(i, 1)
    closed(id)
  }

  function evict(): void {
    while (items.length > limit) {
      const victim = items.find((t) => !t.action) ?? items[0]
      if (!victim) return
      dismiss(victim.id)
    }
  }

  function push(type: ToastType, message: DisplayText, options: number | ToastOptions = {}): number {
    const { timeout = defaultTimeout, action, onClose } = typeof options === 'number' ? { timeout: options } : options
    const id = ++seq
    if (isSilent(message) && (type === 'error' || type === 'warning')) return id
    if (onClose) closing.set(id, onClose)
    items.push(action ? { id, type, message, action } : { id, type, message })
    if (timeout > 0 && !technicalOf(message).some((part) => part.server)) {
      const timer: Timer = { handle: null, remaining: timeout, startedAt: 0, holds: new Set() }
      timers.set(id, timer)
      startTimer(id, timer)
    }
    evict()
    return id
  }

  function hold(id: number, reason: ToastHold): void {
    const timer = timers.get(id)
    if (!timer) return
    if (timer.holds.size === 0 && timer.handle) {
      clearTimeout(timer.handle)
      timer.handle = null
      timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt))
    }
    timer.holds.add(reason)
  }

  function release(id: number, reason: ToastHold): void {
    const timer = timers.get(id)
    if (!timer || !timer.holds.delete(reason) || timer.holds.size > 0) return
    startTimer(id, timer)
  }

  function runAction(id: number): void {
    const action = items.find((t) => t.id === id)?.action
    if (!action) return
    dismiss(id)
    action.run()
  }

  function clear(): void {
    for (const id of [...timers.keys()]) stopTimer(id)
    items.splice(0)
    for (const id of [...closing.keys()]) closed(id)
  }

  const withAction = (type: ToastType) => (m: DisplayText, action: ToastAction, t?: number) => push(type, m, t === undefined ? { action } : { action, timeout: t })

  return {
    items,
    dismiss,
    push,
    hold,
    release,
    runAction,
    clear,
    success: (m: DisplayText, t?: number) => push('success', m, t),
    error: (m: DisplayText, t?: number) => push('error', m, t),
    warning: (m: DisplayText, t?: number) => push('warning', m, t),
    warningWithAction: withAction('warning'),
    errorWithAction: withAction('error'),
    info: (m: DisplayText, t?: number) => push('info', m, t),
  }
}

let store: ReturnType<typeof createToastStore> | null = null

export function useToast() {
  if (!store) store = createToastStore()
  return store
}
