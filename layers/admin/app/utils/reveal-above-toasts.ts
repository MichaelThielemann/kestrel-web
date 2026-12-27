const TOAST_GAP_PX = 8
const TOASTS = '.ui-toasts .ui-toast'

let releaseRoom: (() => void) | null = null
let generation = 0

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node
  }
  return null
}

function toastTopOver(rect: DOMRect): number | null {
  let top: number | null = null
  for (const toast of document.querySelectorAll<HTMLElement>(TOASTS)) {
    const box = toast.getBoundingClientRect()
    if (box.height === 0 || box.right <= rect.left || box.left >= rect.right) continue
    top = top === null ? box.top : Math.min(top, box.top)
  }
  return top
}

function addRoomUntilToastsLeave(scroller: HTMLElement, extra: number): void {
  const region = document.querySelector('.ui-toasts')
  if (!region) return
  const previous = scroller.style.paddingBottom
  const padding = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0
  scroller.style.paddingBottom = `${padding + extra}px`
  const release = () => {
    observer.disconnect()
    scroller.style.paddingBottom = previous
    if (releaseRoom === release) releaseRoom = null
  }
  const observer = new MutationObserver(() => {
    if (!document.querySelector(TOASTS)) release()
  })
  observer.observe(region, { childList: true, subtree: true })
  releaseRoom = release
}

function uncovered(field: HTMLElement): boolean {
  if (typeof document.elementFromPoint !== 'function') return false
  const rect = field.getBoundingClientRect()
  if (rect.height === 0 || rect.top < 0 || rect.bottom > window.innerHeight) return false
  const x = rect.left + Math.min(8, rect.width / 2)
  return [rect.top + 1, rect.bottom - 1].every((y) => {
    const hit = document.elementFromPoint(x, y)
    return hit !== null && field.contains(hit)
  })
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function settled(field: HTMLElement): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return
  let top = field.getBoundingClientRect().top
  for (let still = 0, frames = 0; still < 2 && frames < 30; frames++) {
    await nextFrame()
    const next = field.getBoundingClientRect().top
    still = next === top ? still + 1 : 0
    top = next
  }
}

/**
 * Scrolls the field around `target`, with its message, into the middle of its scroll container, unless it is in view
 * already with nothing drawn over it, and, once the scroll has settled, far enough up that no toast covers it, at most
 * to the top of the container. When the field sits too close to the end of it, room is added below the field until the
 * last toast has left.
 */
export async function revealAboveToasts(target: HTMLElement): Promise<void> {
  releaseRoom?.()
  const own = ++generation
  const field = target.closest<HTMLElement>('.ui-field, .ui-fieldset') ?? target
  if (!uncovered(field) && typeof field.scrollIntoView === 'function') field.scrollIntoView({ block: 'center' })
  await settled(field)
  if (own !== generation) return
  const rect = field.getBoundingClientRect()
  const toastTop = toastTopOver(rect)
  if (toastTop === null) return
  const scroller = scrollParent(target) ?? document.scrollingElement
  if (!(scroller instanceof HTMLElement)) return
  const covered = Math.min(
    Math.ceil(rect.bottom + TOAST_GAP_PX - toastTop),
    Math.floor(rect.top - Math.max(0, scroller.getBoundingClientRect().top)),
  )
  if (covered <= 0) return
  const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
  if (room < covered) addRoomUntilToastsLeave(scroller, covered - room)
  scroller.scrollTop += covered
}

/** Runs `fn` after the next two animation frames, once a toast queued in the same tick has its place on screen. */
export function afterToastsPainted(fn: () => void): void {
  if (typeof requestAnimationFrame !== 'function') {
    fn()
    return
  }
  requestAnimationFrame(() => requestAnimationFrame(fn))
}
