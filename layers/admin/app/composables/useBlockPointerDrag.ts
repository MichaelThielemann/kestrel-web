import { ref, watch } from 'vue'
import { dropGapIndex, reorderTargetIndex, type RowRect } from '../utils/reorder'

export function useBlockPointerDrag(opts: {
  disabled: () => boolean
  count: () => number
  commit: (from: number, to: number) => void
  keys?: () => readonly unknown[]
}) {
  const listEl = ref<HTMLElement | null>(null)
  const dragIndex = ref<number | null>(null)
  const dropGap = ref<number | null>(null)
  const dragOffset = ref(0)
  let startY = 0
  let activePointerId: number | null = null
  let rowRects: RowRect[] = []

  function rowsRects(): RowRect[] {
    const items = listEl.value ? Array.from(listEl.value.children) : []
    return items.map((el) => {
      const rect = el.getBoundingClientRect()
      return { top: rect.top, height: rect.height }
    })
  }

  function onHandleDown(index: number, event: PointerEvent): void {
    if (opts.disabled() || opts.count() < 2) return
    dragIndex.value = index
    dropGap.value = index
    activePointerId = event.pointerId
    startY = event.clientY
    dragOffset.value = 0
    rowRects = rowsRects()
    const handle = event.currentTarget
    if (handle instanceof Element && typeof handle.setPointerCapture === 'function')
      handle.setPointerCapture(event.pointerId)
  }

  function onHandleMove(event: PointerEvent): void {
    if (dragIndex.value === null || event.pointerId !== activePointerId) return
    dropGap.value = dropGapIndex(rowRects, event.clientY)
    dragOffset.value = event.clientY - startY
  }

  function endDrag(): void {
    dragIndex.value = null
    dropGap.value = null
    dragOffset.value = 0
    activePointerId = null
    rowRects = []
  }

  watch(() => JSON.stringify(opts.keys?.()), endDrag)
  watch(opts.disabled, (locked) => {
    if (locked) endDrag()
  })

  function onHandleUp(event: PointerEvent): void {
    if (dragIndex.value === null || event.pointerId !== activePointerId) return
    const from = dragIndex.value
    const gap = dropGap.value ?? from
    endDrag()
    const to = reorderTargetIndex(gap, from)
    if (to !== from) opts.commit(from, to)
  }

  function onHandleCancel(event: PointerEvent): void {
    if (event.pointerId !== activePointerId) return
    endDrag()
  }

  const showsGap = (gap: number) =>
    dragIndex.value !== null && dropGap.value === gap && gap !== dragIndex.value && gap !== dragIndex.value + 1

  return { listEl, dragIndex, dropGap, showsGap, dragOffset, onHandleDown, onHandleMove, onHandleUp, onHandleCancel }
}
