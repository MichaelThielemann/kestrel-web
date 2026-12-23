import { inject, onUnmounted, provide, shallowRef } from 'vue'
import type { InjectionKey, Ref } from 'vue'

const REST_MS = 150
const REACH_PX = 4
const GAP = '[data-insert-gap]'

/** The insert dividers of one field: which of them is open. */
export interface InsertZone {
  open: Readonly<Ref<HTMLElement | null>>
  /** Opens `gap` at once, as for the keyboard. */
  show: (gap: HTMLElement) => void
  /** The keyboard focus left `gap`, which closes it unless the pointer is in the field. */
  blur: (gap: HTMLElement) => void
  forget: (gap: HTMLElement) => void
}

export type InsertZoneHandlers = Partial<Record<'pointermove' | 'pointerleave', (event: PointerEvent) => void>>

export const insertZoneKey = Symbol('kestrel.insertZone') as InjectionKey<InsertZone>

const gapOf = (el: Element | null) => el?.closest<HTMLElement>(GAP) ?? null

/**
 * The rule of the insert dividers of a field: at most one is open; it opens for a pointer that rests on its gap or for
 * the keyboard focus and stays open while the pointer is anywhere in the field, so that no row moves under it. Over
 * the edge of a row the gap beside it opens only if that row stays where it is, and a tooltip or menu lying over the
 * field counts as part of it. The outermost list of a field holds the zone and the lists nested in it share it; bind
 * `handlers` to the field's element.
 */
export function useInsertZone(): { zone: InsertZone, handlers: InsertZoneHandlers } {
  const around = inject(insertZoneKey, null)
  if (around) return { zone: around, handlers: {} }

  const open = shallowRef<HTMLElement | null>(null)
  let inside = false
  let resting: HTMLElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function rest(gap: HTMLElement | null) {
    if (gap === resting) return
    clearTimeout(timer)
    resting = gap
    if (gap && gap !== open.value) timer = setTimeout(() => { open.value = gap }, REST_MS)
  }

  const keepsAbove = (gap: HTMLElement) => !open.value || (gap.compareDocumentPosition(open.value) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

  function gapAtPointer({ target, clientX, clientY }: PointerEvent): HTMLElement | null {
    const direct = target instanceof Element ? gapOf(target) : null
    if (direct || typeof document.elementFromPoint !== 'function') return direct
    const below = gapOf(document.elementFromPoint(clientX, clientY + REACH_PX))
    if (below && keepsAbove(below)) return below
    const above = gapOf(document.elementFromPoint(clientX, clientY - REACH_PX))
    return above && !keepsAbove(above) ? above : null
  }

  function pointermove(event: PointerEvent) {
    if (event.pointerType === 'touch') return
    inside = true
    rest(gapAtPointer(event))
  }

  function overFieldOrOverlay({ currentTarget, clientX, clientY }: PointerEvent): boolean {
    if (!(currentTarget instanceof Element)) return false
    if (currentTarget.querySelector('[aria-haspopup="menu"][aria-expanded="true"]')) return true
    const box = currentTarget.getBoundingClientRect()
    return clientX > box.left && clientX < box.right && clientY > box.top && clientY < box.bottom
  }

  function pointerleave(event: PointerEvent) {
    if (event.pointerType === 'touch' || overFieldOrOverlay(event)) return
    inside = false
    rest(null)
    if (!open.value?.querySelector(':focus-visible')) open.value = null
  }

  const zone: InsertZone = {
    open,
    show: (gap) => {
      clearTimeout(timer)
      open.value = gap
    },
    blur: (gap) => { if (!inside && open.value === gap) open.value = null },
    forget: (gap) => {
      if (resting === gap) rest(null)
      if (open.value === gap) open.value = null
    },
  }
  provide(insertZoneKey, zone)
  onUnmounted(() => clearTimeout(timer))

  return { zone, handlers: { pointermove, pointerleave } }
}
