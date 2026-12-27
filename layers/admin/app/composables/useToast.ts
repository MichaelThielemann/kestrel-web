import { reactive } from 'vue'
import { fixOf, isSilent, plainText, technicalOf, type DisplayText } from '../utils/display-text'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

/**
 * A button inside the toast. Running it dismisses the toast, unless the action carries `done`: the toast then stays, and
 * its button reads `done` for a moment once `run` has resolved to `null`; a text it resolves to replaces the message.
 */
export type ToastAction =
  | { label: string; run: () => void; done?: undefined }
  | { label: string; run: () => Promise<DisplayText | null>; done: string }

export interface Toast {
  id: number
  type: ToastType
  message: DisplayText
  action?: ToastAction
  /** The button reads the `done` of its action. */
  confirmed?: boolean
}

const CONFIRMED_MS = 2000

/** Options for `push`; a bare number as the third argument is the timeout. */
export interface ToastOptions {
  /** Milliseconds until the toast leaves; 0 keeps it until dismissed, as does a message that says what to do. */
  timeout?: number
  action?: ToastAction
  /** Heard once when the toast leaves, however it does. */
  onClose?: () => void
}

/** Why a toast's timeout is held: the pointer rests on it, or focus is inside it. */
export type ToastHold = 'hover' | 'focus'

interface Timer {
  handle: ReturnType<typeof setTimeout> | null
  remaining: number
  startedAt: number
  holds: Set<ToastHold>
}

/**
 * The toast queue. A toast that says what to do, carries a folded text of the server or has the timeout 0 stays until it
 * is closed, or until another says the same. Of the others at most `limit` show: a new one puts out the oldest without
 * an action, and one with an action goes only when each of them carries one. A held toast does not time out.
 */
export function createToastStore(opts: { limit?: number; defaultTimeout?: number } = {}) {
  const limit = opts.limit ?? 4
  const defaultTimeout = opts.defaultTimeout ?? 4000
  const items = reactive<Toast[]>([])
  const timers = new Map<number, Timer>()
  const closing = new Map<number, () => void>()
  const confirming = new Map<number, ReturnType<typeof setTimeout>>()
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

  function stopConfirming(id: number): void {
    clearTimeout(confirming.get(id))
    confirming.delete(id)
  }

  function startTimer(id: number, timer: Timer): void {
    timer.startedAt = Date.now()
    timer.handle = setTimeout(() => dismiss(id), timer.remaining)
  }

  function dismiss(id: number): void {
    stopTimer(id)
    stopConfirming(id)
    const i = items.findIndex((t) => t.id === id)
    if (i !== -1) items.splice(i, 1)
    closed(id)
  }

  function evict(newest: number): void {
    for (
      let timed = items.filter((t) => timers.has(t.id));
      timed.length > limit;
      timed = items.filter((t) => timers.has(t.id))
    ) {
      const victim =
        timed.find((t) => !t.action && t.id !== newest) ?? (timed.every((t) => t.action) ? timed[0] : undefined)
      if (!victim) return
      dismiss(victim.id)
    }
  }

  const stays = (message: DisplayText): boolean =>
    fixOf(message) !== undefined || technicalOf(message).some((part) => part.server)

  function replaceSame(type: ToastType, message: DisplayText): void {
    const said = plainText(message)
    const same = items.find(
      (toast) => toast.type === type && !toast.action && !closing.has(toast.id) && plainText(toast.message) === said,
    )
    if (same) dismiss(same.id)
  }

  function push(type: ToastType, message: DisplayText, options: number | ToastOptions = {}): number {
    const { timeout = defaultTimeout, action, onClose } = typeof options === 'number' ? { timeout: options } : options
    const id = ++seq
    if (isSilent(message) && (type === 'error' || type === 'warning')) return id
    const kept = timeout <= 0 || stays(message)
    if (kept && !action && !onClose) replaceSame(type, message)
    if (onClose) closing.set(id, onClose)
    items.push(action ? { id, type, message, action } : { id, type, message })
    if (!kept) {
      const timer: Timer = { handle: null, remaining: timeout, startedAt: 0, holds: new Set() }
      timers.set(id, timer)
      startTimer(id, timer)
    }
    evict(id)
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

  async function confirm(id: number, answer: Promise<DisplayText | null>): Promise<void> {
    const instead = await answer
    const toast = items.find((t) => t.id === id)
    if (!toast) return
    stopConfirming(id)
    toast.confirmed = instead === null
    if (instead === null)
      confirming.set(
        id,
        setTimeout(() => {
          confirming.delete(id)
          toast.confirmed = false
        }, CONFIRMED_MS),
      )
    else toast.message = instead
  }

  function runAction(id: number): void {
    const action = items.find((t) => t.id === id)?.action
    if (!action) return
    if (action.done !== undefined) {
      void confirm(id, action.run())
      return
    }
    dismiss(id)
    action.run()
  }

  function clear(): void {
    for (const id of [...timers.keys()]) stopTimer(id)
    for (const id of [...confirming.keys()]) stopConfirming(id)
    items.splice(0)
    for (const id of [...closing.keys()]) closed(id)
  }

  const withAction = (type: ToastType) => (m: DisplayText, action: ToastAction, t?: number) =>
    push(type, m, t === undefined ? { action } : { action, timeout: t })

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
