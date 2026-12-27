import { computed, watch } from 'vue'
import { countMessage } from '../utils/count-message'
import type { useMediaLibrary } from './useMediaLibrary'
import type { useMediaUsage } from './useMediaUsage'
import { useMediaSelectAll, type FilesAction } from './useMediaSelectAll'
import { useMediaSelection, type UseMediaSelectionOptions } from './useMediaSelection'
import type { MediaTarget } from '../utils/media-capabilities'
import { useSelectionAnnouncement } from '#kestrel-admin/composables/useSelectionAnnouncement'
import { chosenText } from '#kestrel-admin/composables/useSelectionBar'
import { useT } from '#kestrel-admin/composables/useT'

/** The selection of the media library with what the library says about it. In the library itself it outlasts paging and another order, takes every listed file at once, and ends with a change of folder, search or filter; a picker keeps its own rules, see `useMediaSelection`. */
export function useMediaLibrarySelection({
  lib,
  usage,
  ...opts
}: UseMediaSelectionOptions & {
  lib: ReturnType<typeof useMediaLibrary>
  usage: Pick<ReturnType<typeof useMediaUsage>, 'filter'>
  /** Whether files go to the trash, which takes any number of them. */
  trash: () => boolean
}) {
  const { t, lang } = useT()
  const inLibrary = opts.mode === 'library'
  const selection = useMediaSelection(opts)
  const { scope, notice, said, reading, run, stop, takes } = useMediaSelectAll({
    lib,
    usageFilter: usage.filter,
    selection,
    files: () => opts.items.value.filter((item) => item.type === 'file').length,
  })

  const label = computed(() =>
    inLibrary
      ? chosenText(t, lang.value, selection.count.value, selection.elsewhere.value)
      : countMessage(t, opts.mode === 'pick-multi' ? 'selection.countHere' : 'selection.count', selection.count.value),
  )
  const announced = useSelectionAnnouncement(
    () => selection.count.value,
    () => label.value,
    () => t('media.selection.cleared'),
  )

  if (inLibrary) {
    watch(
      () => JSON.stringify([lib.folder.value, lib.search.value.trim(), lib.typeFilter.value, usage.filter.value]),
      () => {
        selection.clear()
      },
      { flush: 'sync' },
    )
  }

  function onEscape(): boolean {
    if (!reading.value) return false
    stop()
    return true
  }

  const page = computed(() => {
    const files = opts.items.value.filter((item) => item.type === 'file')
    const allFiles = inLibrary && files.length > 0 && files.every(selection.isSelected)
    return {
      pageCount: selection.selectableCount.value,
      allSelected: selection.allSelected.value,
      foldersLeft: allFiles
        ? opts.items.value.filter((item) => item.type === 'folder' && !selection.isSelected(item)).length
        : 0,
    }
  })

  return {
    /** What the page shows that can still be chosen; `foldersLeft` counts the folders once every file of it is chosen. */
    page,
    selection,
    label,
    notice,
    reading,
    onEscape,
    selectAll: run,
    status: computed(() => said.value ?? announced.value),
    scope: computed(() => (inLibrary ? scope.value : undefined)),
    /** Whether the library lists more files than the page shows, so that the bar has them to offer or says why not. */
    listsMore: computed(() => inLibrary && (scope.value.all !== undefined || scope.value.tooMany !== undefined)),
    /** Whether an action takes that many files at once. */
    fits: (action: FilesAction, targets: readonly MediaTarget[]) =>
      !inLibrary ||
      (action === 'delete' && opts.trash()) ||
      takes(action, targets.filter(({ type }) => type === 'file').length),
  }
}
