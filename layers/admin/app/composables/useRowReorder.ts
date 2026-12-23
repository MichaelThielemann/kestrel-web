import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import { useBlockPointerDrag } from './useBlockPointerDrag'
import { useKeyboardLift } from './useKeyboardLift'

export interface UseRowReorderOptions {
  keys: Ref<number[]>
  list: Readonly<Ref<HTMLElement | null>>
  disabled: () => boolean
  say: (message: 'lifted' | 'moved' | 'dropped' | 'cancelled', key: number, at: number) => void
  move: (from: number, to: number) => void
  /** Moves made by dragging, which nothing has announced yet. */
  dragged: (from: number, to: number) => void
  focusGrip: (key: number) => void
}

/** Reordering repeater rows from their grip, by pointer and by keyboard. */
export function useRowReorder(opts: UseRowReorderOptions) {
  const lift = useKeyboardLift<number>({
    keys: () => opts.keys.value,
    disabled: opts.disabled,
    say: opts.say,
    commit: opts.move,
    focusGrip: opts.focusGrip,
  })
  const drag = useBlockPointerDrag({
    disabled: () => opts.disabled() || lift.liftedKey.value !== undefined,
    count: () => opts.keys.value.length,
    commit: opts.dragged,
    keys: () => opts.keys.value,
  })
  watch(opts.list, (el) => { drag.listEl.value = el }, { immediate: true })
  const shown = computed(() => lift.order.value.map((key) => opts.keys.value.indexOf(key)).filter((i) => i >= 0))
  const showsGap = (gap: number) => drag.dragIndex.value !== null && drag.dropGap.value === gap && gap !== drag.dragIndex.value && gap !== drag.dragIndex.value + 1

  return { lift, drag, shown, showsGap }
}
