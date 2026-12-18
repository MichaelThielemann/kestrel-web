const TOAST_GAP_PX = 8

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return node
  }
  return null
}

function toastTopOver(rect: DOMRect): number | null {
  let top: number | null = null
  for (const toast of document.querySelectorAll<HTMLElement>('.ui-toasts .ui-toast')) {
    const box = toast.getBoundingClientRect()
    if (box.height === 0 || box.right <= rect.left || box.left >= rect.right) continue
    top = top === null ? box.top : Math.min(top, box.top)
  }
  return top
}

/**
 * Scrolls the field around `target`, with its message, into the middle of its scroll container and then far enough
 * up that no toast covers it, adding room at the end of the container when the field sits too close to it.
 */
export function revealAboveToasts(target: HTMLElement): void {
  const field = target.closest<HTMLElement>('.ui-field, .ui-fieldset') ?? target
  if (typeof field.scrollIntoView === 'function') field.scrollIntoView({ block: 'center' })
  const rect = field.getBoundingClientRect()
  const toastTop = toastTopOver(rect)
  if (toastTop === null) return
  const covered = Math.ceil(rect.bottom + TOAST_GAP_PX - toastTop)
  if (covered <= 0) return
  const scroller = scrollParent(target) ?? document.scrollingElement
  if (!(scroller instanceof HTMLElement)) return
  const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
  if (room < covered) {
    const padding = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0
    scroller.style.paddingBottom = `${padding + covered - room}px`
  }
  scroller.scrollTop += covered
}

/** Runs `fn` after the next two animation frames, once a toast queued in the same tick has its place on screen. */
export function afterPaint(fn: () => void): void {
  if (typeof requestAnimationFrame !== 'function') {
    fn()
    return
  }
  requestAnimationFrame(() => requestAnimationFrame(fn))
}
