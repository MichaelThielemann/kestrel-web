import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Ref } from 'vue'

const REST_MS = 150
const REACH_PX = 4
const GAP = '[data-insert-gap]'
const DIALOG = '[role="dialog"], [role="alertdialog"], dialog'
const OPEN_POPUP = '[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]'
const EVENTS = ['pointermove', 'pointerover', 'pointerout'] as const

/** The insert dividers on the page: which of them is open. */
export interface InsertZone {
  open: Readonly<Ref<HTMLElement | null>>
  /** Opens `gap` at once, as for the keyboard. */
  show: (gap: HTMLElement) => void
  /** The keyboard focus left `gap`, which closes it unless the pointer is in its scroll area. */
  blur: (gap: HTMLElement) => void
  forget: (gap: HTMLElement) => void
}

interface PointerAt {
  target: EventTarget | null
  x: number
  y: number
}

const gapOf = (el: Element | null) => el?.closest<HTMLElement>(GAP) ?? null

function scrollArea(from: Element): Element {
  let outermost: Element | undefined
  for (let el = from.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el)
    if (overflowY !== 'auto' && overflowY !== 'scroll') continue
    if (el.scrollHeight > el.clientHeight) return el
    outermost = el
  }
  return outermost ?? document.documentElement
}

function holds(within: Element, { target, x, y }: PointerAt): boolean {
  if (within === document.documentElement) return x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight
  if (target instanceof Node && within.contains(target)) return true
  const dialog = target instanceof Element ? target.closest(DIALOG) : null
  if (dialog && !dialog.contains(within)) return true
  if (within.querySelector(OPEN_POPUP)) return true
  const box = within.getBoundingClientRect()
  return x > box.left && x < box.right && y > box.top && y < box.bottom
}

function createZone() {
  const open = shallowRef<HTMLElement | null>(null)
  let area: Element | undefined
  let pointer: PointerAt | undefined
  let resting: HTMLElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let users = 0

  const held = () => area !== undefined && pointer !== undefined && holds(area, pointer)

  function show(gap: HTMLElement) {
    clearTimeout(timer)
    area = scrollArea(gap)
    open.value = gap
  }

  function rest(gap: HTMLElement | null) {
    if (gap === resting) return
    clearTimeout(timer)
    resting = gap
    if (gap && gap !== open.value) timer = setTimeout(() => show(gap), REST_MS)
  }

  const keepsAbove = (gap: HTMLElement) =>
    !open.value || (gap.compareDocumentPosition(open.value) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

  function gapAtPointer({ target, clientX, clientY }: PointerEvent): HTMLElement | null {
    const direct = target instanceof Element ? gapOf(target) : null
    if (direct || typeof document.elementFromPoint !== 'function') return direct
    const below = gapOf(document.elementFromPoint(clientX, clientY + REACH_PX))
    if (below && keepsAbove(below)) return below
    const above = gapOf(document.elementFromPoint(clientX, clientY - REACH_PX))
    return above && !keepsAbove(above) ? above : null
  }

  function onPointer(event: PointerEvent) {
    if (event.pointerType === 'touch') return
    const leftWindow = event.type === 'pointerout'
    if (leftWindow && event.relatedTarget) return
    pointer = { target: leftWindow ? null : event.target, x: event.clientX, y: event.clientY }
    if (leftWindow) rest(null)
    else if (event.type === 'pointermove') rest(gapAtPointer(event))
    if (open.value && !held() && !open.value.querySelector(':focus-visible')) open.value = null
  }

  const zone: InsertZone = {
    open,
    show,
    blur: (gap) => {
      if (open.value === gap && !held()) open.value = null
    },
    forget: (gap) => {
      if (resting === gap) rest(null)
      if (open.value === gap) open.value = null
    },
  }

  function attach() {
    if (users++ === 0) for (const type of EVENTS) document.addEventListener(type, onPointer, { passive: true })
  }

  function detach() {
    if (--users > 0) return
    for (const type of EVENTS) document.removeEventListener(type, onPointer)
    rest(null)
    pointer = undefined
    area = undefined
    open.value = null
  }

  return { zone, attach, detach }
}

const shared = createZone()

/**
 * The rule of the insert dividers: at most one is open. It opens for a pointer that rests on its gap or for the
 * keyboard focus and stays open while the pointer is anywhere in the scroll area around it, so that no row moves
 * under the pointer, whichever list the row belongs to. Over the edge of a row the gap beside it opens only if that
 * row stays where it is.
 */
export function useInsertZone(): InsertZone {
  onMounted(shared.attach)
  onUnmounted(shared.detach)
  return shared.zone
}
