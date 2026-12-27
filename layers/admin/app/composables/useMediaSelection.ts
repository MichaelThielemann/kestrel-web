import { computed, ref, watch, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { computeRange, itemKey, type LibraryItem } from '../utils/library'
import { toOpItem, type OpItem } from '../utils/ops'

/** `library` selects files and folders; `pick-multi` picks files and keeps picks from other folders; `pick-single` holds one file. */
export type MediaSelectionMode = 'library' | 'pick-multi' | 'pick-single'

export interface UseMediaSelectionOptions {
  mode: MediaSelectionMode
  /** The items the library lists right now, in display order. */
  items: Ref<LibraryItem[]>
  /** File ids selected from the start; only `pick-multi` keeps them. */
  initial?: readonly string[]
  /** An item that cannot be selected right now; a selected one can still be deselected. */
  isBlocked?: (item: LibraryItem) => boolean
}

/** Pointer modifiers of a click on a tile, row or checkbox. */
export interface SelectMods {
  toggle: boolean
  range: boolean
}

const FILE_PREFIX = 'file:'

/** The one selection of the media library, its multi-pick and its context menu. In `library` mode a chosen file stays chosen when another page shows, as the list showed it last, and every action takes it along; a folder that is no longer listed drops out, and `pick-single` lets go of its file as well. `pick-multi` keeps picks that are not listed and drops them only through `forget` or `clear`; there actions, `clearListed` among them, act on the listed part. `extend` selects from the anchor to an item on top of the selection from before the extension began, so moving back shrinks it; any other change ends the extension. */
export function useMediaSelection(opts: UseMediaSelectionOptions) {
  const { mode, items } = opts
  const selected = ref<ReadonlySet<string>>(
    new Set(mode === 'pick-multi' ? (opts.initial ?? []).map((id) => `${FILE_PREFIX}${id}`) : []),
  )
  let anchor: string | null = null
  let extendBase: ReadonlySet<string> | null = null
  const kept = new Map<string, MediaItem>()
  const shown = computed(() => new Set(items.value.map(itemKey)))

  const isSelected = (item: LibraryItem) => selected.value.has(itemKey(item))

  function isSelectable(item: LibraryItem): boolean {
    if (mode !== 'library' && item.type !== 'file') return false
    return isSelected(item) || !opts.isBlocked?.(item)
  }

  const selectableItems = computed(() => items.value.filter(isSelectable))
  const filesElsewhere = computed(() =>
    (mode === 'library' ? [...selected.value] : []).flatMap((key) => {
      const file = shown.value.has(key) ? undefined : kept.get(key)
      return file === undefined ? [] : [file]
    }),
  )
  const selectedItems = computed<LibraryItem[]>(() => [
    ...items.value.filter(isSelected),
    ...filesElsewhere.value.map((file) => ({ type: 'file' as const, file })),
  ])
  const count = computed(() => selectedItems.value.length)
  const selectableCount = computed(() => selectableItems.value.length)
  const allSelected = computed(() => selectableItems.value.length > 0 && selectableItems.value.every(isSelected))
  const someSelected = computed(() => !allSelected.value && items.value.some(isSelected))
  const selectedFileIds = computed(() =>
    [...selected.value].filter((k) => k.startsWith(FILE_PREFIX)).map((k) => k.slice(FILE_PREFIX.length)),
  )
  const chosenFiles = computed<ReadonlySet<string>>(() => new Set(selectedFileIds.value))

  function hold(keys: ReadonlySet<string>) {
    for (const key of [...kept.keys()]) if (!keys.has(key)) kept.delete(key)
    for (const item of items.value)
      if (item.type === 'file' && keys.has(itemKey(item))) kept.set(itemKey(item), item.file)
    if (keys !== selected.value) selected.value = keys
  }

  function set(keys: Iterable<string>) {
    extendBase = null
    hold(new Set(keys))
  }

  function select(item: LibraryItem) {
    if (!isSelectable(item)) return
    const key = itemKey(item)
    if (mode === 'pick-multi') set([...selected.value, key])
    else set([key])
    anchor = key
  }

  function toggle(item: LibraryItem) {
    if (!isSelectable(item)) return
    const key = itemKey(item)
    if (selected.value.has(key)) set([...selected.value].filter((k) => k !== key))
    else set(mode === 'pick-single' ? [key] : [...selected.value, key])
    anchor = key
  }

  function range(item: LibraryItem) {
    if (mode === 'pick-single') {
      select(item)
      return
    }
    if (!isSelectable(item)) return
    const keys = selectableItems.value.map(itemKey)
    const target = itemKey(item)
    set(computeRange(keys, anchor ?? target, target, new Set(selected.value)))
    anchor ??= target
  }

  function extend(from: LibraryItem | undefined, to: LibraryItem) {
    if (mode === 'pick-single') {
      select(to)
      return
    }
    if (!isSelectable(to)) return
    const target = itemKey(to)
    if (extendBase === null) {
      extendBase = selected.value
      anchor = from && isSelectable(from) ? itemKey(from) : target
    }
    hold(computeRange(selectableItems.value.map(itemKey), anchor ?? target, target, new Set(extendBase)))
  }

  function endExtend() {
    extendBase = null
  }

  function activate(item: LibraryItem, mods: SelectMods) {
    if (mods.range) range(item)
    else if (mods.toggle || mode === 'pick-multi' || (mode === 'library' && count.value > 0)) toggle(item)
    else select(item)
  }

  function selectAll() {
    if (mode === 'pick-single') return
    set([...selected.value, ...selectableItems.value.map(itemKey)])
  }

  function deselectAll() {
    set([...selected.value].filter((k) => !shown.value.has(k)))
  }

  function chooseFiles(files: readonly MediaItem[]) {
    for (const file of files) kept.set(`${FILE_PREFIX}${file.id}`, file)
    set([
      ...[...selected.value].filter((k) => !k.startsWith(FILE_PREFIX)),
      ...files.map((file) => `${FILE_PREFIX}${file.id}`),
    ])
  }

  function clear(): boolean {
    const had = selected.value.size > 0
    set([])
    anchor = null
    return had
  }

  function clearListed(): boolean {
    if (mode !== 'pick-multi') return clear()
    const had = count.value > 0
    deselectAll()
    return had
  }

  function forget(fileIds: readonly string[]) {
    const drop = new Set(fileIds.map((id) => `${FILE_PREFIX}${id}`))
    set([...selected.value].filter((k) => !drop.has(k)))
    if (anchor && drop.has(anchor)) anchor = null
  }

  const selectedTargets = (): OpItem[] => selectedItems.value.map(toOpItem)

  if (mode !== 'pick-multi') {
    watch(
      items,
      () => {
        const staying = [...selected.value].filter(
          (k) => shown.value.has(k) || (mode === 'library' && k.startsWith(FILE_PREFIX)),
        )
        if (staying.length !== selected.value.size) set(staying)
        else hold(selected.value)
        if (anchor && !shown.value.has(anchor)) anchor = null
      },
      { flush: 'sync' },
    )
  }

  return {
    mode,
    selected,
    count,
    selectableCount,
    selectedItems,
    selectedFileIds,
    allSelected,
    someSelected,
    chosenFiles,
    filesElsewhere,
    /** How many chosen files the list does not show. */
    elsewhere: computed(() => filesElsewhere.value.length),
    isSelected,
    isSelectable,
    select,
    toggle,
    range,
    extend,
    endExtend,
    activate,
    selectAll,
    deselectAll,
    chooseFiles,
    clear,
    clearListed,
    forget,
    selectedTargets,
  }
}

export type MediaSelection = ReturnType<typeof useMediaSelection>
