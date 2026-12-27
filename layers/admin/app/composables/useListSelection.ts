import { computed, reactive, watch, type Ref } from 'vue'

type Row = Record<string, unknown>

/**
 * The chosen entries of a list, by id. An entry stays chosen when another page shows: `entryOf` answers what
 * `describe` says of its row while the list shows it, and what it last said afterwards. `choose` replaces the choice as a whole.
 */
export function useListSelection<T = undefined>(rows: Ref<Row[]>, describe?: (row: Row) => T) {
  const selected = reactive(new Set<string>())
  const kept = new Map<string, T>()
  const shown = computed(() => new Map(rows.value.map((row) => [String(row.id), describe?.(row)])))
  const pageIds = computed(() => [...shown.value.keys()])
  const chosenHere = computed(() => pageIds.value.filter((id) => selected.has(id)).length)
  const allSelected = computed(() => pageIds.value.length > 0 && chosenHere.value === pageIds.value.length)
  const headerIndeterminate = computed(() => chosenHere.value > 0 && !allSelected.value)

  const entryOf = (id: string): T | undefined => shown.value.get(id) ?? kept.get(id)

  function keep(id: string) {
    const entry = shown.value.get(id)
    if (entry !== undefined) kept.set(id, entry)
  }
  watch(
    shown,
    (now) => {
      for (const id of now.keys()) if (selected.has(id)) keep(id)
    },
    { flush: 'sync' },
  )

  function toggleRow(id: string, on: boolean) {
    if (on) {
      selected.add(id)
      keep(id)
    } else {
      selected.delete(id)
      kept.delete(id)
    }
  }
  function toggleAll(on: boolean) {
    for (const id of pageIds.value) toggleRow(id, on)
  }
  function clear() {
    selected.clear()
    kept.clear()
  }
  function choose(entries: ReadonlyMap<string, T>) {
    for (const [id, entry] of entries) {
      selected.add(id)
      kept.set(id, entry)
      keep(id)
    }
    for (const id of [...selected]) if (!entries.has(id)) toggleRow(id, false)
  }

  return {
    selected,
    allSelected,
    headerIndeterminate,
    toggleRow,
    toggleAll,
    clear,
    choose,
    entryOf,
    shows: (id: string): boolean => shown.value.has(id),
    /** How many chosen entries the list does not show. */
    elsewhere: computed(() => selected.size - chosenHere.value),
  }
}
