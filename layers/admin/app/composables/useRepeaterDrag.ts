import { ref } from 'vue'

/** Reordering the rows of a list by dragging their handle. */
export function useRepeaterDrag(opts: { disabled: () => boolean | undefined, drop: (from: number, to: number) => void }) {
  const dragIndex = ref<number | null>(null)
  const overIndex = ref<number | null>(null)

  function start(i: number, event: DragEvent) {
    if (opts.disabled()) return
    dragIndex.value = i
    const transfer = event.dataTransfer
    if (!transfer) return
    transfer.effectAllowed = 'move'
    transfer.setData('text/plain', String(i))
    const row = event.target instanceof Element ? event.target.closest('.ui-repeater__row') : null
    if (row && typeof transfer.setDragImage === 'function') transfer.setDragImage(row, 0, 0)
  }

  function enter(i: number) {
    if (dragIndex.value !== null) overIndex.value = i
  }

  function leave(event: DragEvent) {
    const related = event.relatedTarget instanceof Node ? event.relatedTarget : null
    if (event.currentTarget instanceof Element && !event.currentTarget.contains(related)) overIndex.value = null
  }

  function end() {
    dragIndex.value = null
    overIndex.value = null
  }

  function drop(i: number) {
    if (opts.disabled() || dragIndex.value === null) return
    if (dragIndex.value !== i) opts.drop(dragIndex.value, i)
    end()
  }

  return { dragIndex, overIndex, start, enter, leave, drop, end }
}
