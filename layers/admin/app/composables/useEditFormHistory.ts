import { computed, shallowRef } from 'vue'
import { snapshotValues } from '../utils/edit-form'

const COALESCE_MS = 600
const HISTORY_LIMIT = 100

export interface UseEditFormHistoryOptions {
  values: Record<string, unknown>
  onRestore: () => void
}

export function useEditFormHistory(opts: UseEditFormHistoryOptions) {
  const { values, onRestore } = opts

  const past = shallowRef<Record<string, unknown>[]>([])
  const future = shallowRef<Record<string, unknown>[]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)
  let coalesceKey = ''
  let coalesceAt = 0

  function recordHistory(name: string) {
    const now = Date.now()
    const coalesce = name === coalesceKey && now - coalesceAt < COALESCE_MS
    coalesceKey = name
    coalesceAt = now
    if (coalesce) return
    past.value = [...past.value, snapshotValues(values)].slice(-HISTORY_LIMIT)
    future.value = []
  }

  function restore(snap: Record<string, unknown>) {
    const fresh = snapshotValues(snap)
    for (const k of Object.keys(fresh)) values[k] = fresh[k]
    for (const k of Object.keys(values)) if (!(k in fresh)) Reflect.deleteProperty(values, k)
    coalesceKey = ''
    onRestore()
  }

  function undo() {
    const snap = past.value.at(-1)
    if (!snap) return
    future.value = [...future.value, snapshotValues(values)]
    past.value = past.value.slice(0, -1)
    restore(snap)
  }

  function redo() {
    const snap = future.value.at(-1)
    if (!snap) return
    past.value = [...past.value, snapshotValues(values)]
    future.value = future.value.slice(0, -1)
    restore(snap)
  }

  function resetHistory() {
    past.value = []
    future.value = []
    coalesceKey = ''
  }

  return { canUndo, canRedo, recordHistory, undo, redo, resetHistory }
}
