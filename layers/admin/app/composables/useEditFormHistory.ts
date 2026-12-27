import { computed, ref, shallowRef } from 'vue'
import { historySize, readSnapshot, takeSnapshot } from '../utils/history-snapshot'
import type { HistorySnapshot } from '../utils/history-snapshot'
import { restoreRowMemory, type RowMemory } from '../utils/row-memory'
import type { ValueVersionsHandle } from './useValueVersions'

const COALESCE_MS = 600
const HISTORY_LIMIT = 100
const HISTORY_SIZE_LIMIT = 8_000_000

export interface UseEditFormHistoryOptions {
  values: Record<string, unknown>
  versions: ValueVersionsHandle
  /** The memory of the lists of the form, whose keys an undo brings back with the rows. */
  rowMemory?: Map<string, RowMemory>
  /** Called before an undo or redo writes the values. */
  beforeRestore?: () => void
  onRestore: () => void
  /** Called before every edit with the number of undo steps. */
  onRecord?: (depth: number) => void
}

interface HistoryStep extends HistorySnapshot {
  rowMemory: ReadonlyMap<string, RowMemory>
}

function bounded(stack: HistoryStep[]): HistoryStep[] {
  let out = stack.slice(-HISTORY_LIMIT)
  while (out.length > 1 && historySize(out) > HISTORY_SIZE_LIMIT) out = out.slice(1)
  return out
}

export function useEditFormHistory(opts: UseEditFormHistoryOptions) {
  const { values, versions, beforeRestore, onRestore } = opts

  const past = shallowRef<HistoryStep[]>([])
  const future = shallowRef<HistoryStep[]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)
  const restores = ref(0)
  let coalesceKey = ''
  let coalesceAt = 0

  function pushCurrent(stack: HistoryStep[]): HistoryStep[] {
    return bounded([
      ...stack,
      { ...takeSnapshot(values, versions.snapshot(), stack.at(-1)), rowMemory: new Map(opts.rowMemory) },
    ])
  }

  function recordHistory(name: string) {
    opts.onRecord?.(past.value.length)
    const now = Date.now()
    const coalesce = name === coalesceKey && now - coalesceAt < COALESCE_MS
    coalesceKey = name
    coalesceAt = now
    if (coalesce) return
    past.value = pushCurrent(past.value)
    future.value = []
  }

  function ownStep(write: () => void) {
    coalesceKey = ''
    write()
    coalesceKey = ''
  }

  function peek(forward: boolean): Record<string, unknown> | undefined {
    const snap = (forward ? future : past).value.at(-1)
    return snap && readSnapshot(snap)
  }

  function restore(snap: HistoryStep) {
    const fresh = readSnapshot(snap)
    beforeRestore?.()
    if (opts.rowMemory) restoreRowMemory(opts.rowMemory, snap.rowMemory)
    for (const k of Object.keys(fresh)) values[k] = fresh[k]
    for (const k of Object.keys(values)) if (!(k in fresh)) Reflect.deleteProperty(values, k)
    versions.restore(snap.versions)
    coalesceKey = ''
    restores.value++
    onRestore()
  }

  function undo() {
    const snap = past.value.at(-1)
    if (!snap) return
    future.value = pushCurrent(future.value)
    past.value = past.value.slice(0, -1)
    restore(snap)
  }

  function redo() {
    const snap = future.value.at(-1)
    if (!snap) return
    past.value = pushCurrent(past.value)
    future.value = future.value.slice(0, -1)
    restore(snap)
  }

  function resetHistory() {
    past.value = []
    future.value = []
    coalesceKey = ''
  }

  return {
    depth: () => past.value.length,
    restores,
    canUndo,
    canRedo,
    recordHistory,
    ownStep,
    peek,
    undo,
    redo,
    resetHistory,
  }
}
