import type { MediaItem } from '#kestrel-admin/types/api'
import { itemKey, type LibraryItem } from '../utils/library'
import type { MediaSelection, MediaSelectionMode, SelectMods } from './useMediaSelection'

interface MediaClickOptions {
  mode: MediaSelectionMode
  selection: MediaSelection
  showsDetail: () => boolean
  onChoose: () => void
  open: (file: MediaItem) => void
}

/**
 * What clicks in the media library do to its selection. The first click of a double click may take the file out of the
 * selection; the second one, which opens it, puts it back.
 */
export function useMediaClicks({ mode, selection, showsDetail, onChoose, open }: MediaClickOptions) {
  const inLibrary = mode === 'library'
  let deselected: string | null = null

  function onSelect(item: LibraryItem, mods: SelectMods): void {
    onChoose()
    const wasSelected = selection.isSelected(item)
    if (inLibrary && showsDetail() && !mods.toggle && !mods.range) selection.select(item)
    else selection.activate(item, mods)
    deselected = inLibrary && wasSelected && !selection.isSelected(item) ? itemKey(item) : null
  }

  function onOpenItem(item: LibraryItem, pointer = false): void {
    if (item.type !== 'file') return
    const reselect = pointer && deselected === itemKey(item) && !selection.isSelected(item)
    deselected = null
    if (!inLibrary) return onSelect(item, { toggle: false, range: false })
    if (reselect) selection.toggle(item)
    open(item.file)
  }

  function onBackgroundClick(): void {
    if (mode !== 'pick-multi') selection.clear()
  }

  return { onSelect, onOpenItem, onBackgroundClick }
}
