import { computed, shallowRef, watch } from 'vue'
import { reorder } from '../utils/reorder'

export interface UseKeyboardLiftOptions<K> {
  keys: () => readonly K[]
  disabled: () => boolean
  /** Reports each step of a lifted entry; `at` is its position before the step is committed. */
  say: (message: 'lifted' | 'moved' | 'dropped' | 'cancelled', key: K, at: number) => void
  commit: (from: number, to: number) => void
  focusGrip: (key: K) => void
}

/** Reordering a list from a grip: Space lifts an entry, the arrow keys move it, Space drops it and Escape cancels. A change of `keys` under a lifted entry cancels too. */
export function useKeyboardLift<K>(opts: UseKeyboardLiftOptions<K>) {
  const lifted = shallowRef<{ key: K; from: number; order: K[] } | null>(null)
  const order = computed<readonly K[]>(() => lifted.value?.order ?? opts.keys())

  function cancel() {
    const state = lifted.value
    if (!state) return
    lifted.value = null
    opts.say('cancelled', state.key, state.from)
  }

  watch(
    () => JSON.stringify(opts.keys()),
    () => {
      const state = lifted.value
      if (!state) return
      lifted.value = null
      const at = opts.keys().indexOf(state.key)
      if (at < 0) return
      opts.say('cancelled', state.key, at)
      opts.focusGrip(state.key)
    },
  )

  function onGripKeydown(key: K, event: KeyboardEvent) {
    if (opts.disabled() || opts.keys().length < 2) return
    const state = lifted.value
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault()
      if (!state) {
        const from = opts.keys().indexOf(key)
        lifted.value = { key, from, order: [...opts.keys()] }
        opts.say('lifted', key, from)
        return
      }
      const to = state.order.indexOf(state.key)
      lifted.value = null
      opts.say('dropped', key, to)
      if (to !== state.from) opts.commit(state.from, to)
      opts.focusGrip(key)
      return
    }
    if (!state) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      cancel()
      opts.focusGrip(key)
      return
    }
    const dir = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!dir) return
    event.preventDefault()
    const at = state.order.indexOf(state.key)
    const to = at + dir
    if (to < 0 || to >= state.order.length) return
    lifted.value = { ...state, order: reorder(state.order, at, to) }
    opts.say('moved', key, to)
    opts.focusGrip(key)
  }

  function onGripBlur(event: FocusEvent) {
    if (lifted.value && event.relatedTarget instanceof Element) cancel()
  }

  return { order, liftedKey: computed(() => lifted.value?.key), onGripKeydown, onGripBlur }
}
