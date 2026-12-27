import { ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { useMediaMoveTo, type UseMediaMoveToOptions } from '#kestrel-admin/composables/useMediaMoveTo'
import type { LibraryItem } from '../utils/library'
import { effectiveTargets, toOpItem } from '../utils/ops'
import { useMediaDnd, type DropResult } from './useMediaDnd'

export interface UseMediaLibraryDragOptions extends UseMediaMoveToOptions {
  /** The files listed, with the versions a job moves them from. */
  files: () => MediaItem[]
  currentFolder: () => string
  onDrop: (result: DropResult) => void
}

/** Drag and drop in the media library: dragging a selected tile drags the selection, dropping on a folder moves it as `moveTo` does, and dropped files go to `onDrop`. `moving` has what a move from the browser did not get done. */
export function useMediaLibraryDrag(opts: UseMediaLibraryDragOptions) {
  const dragged = ref<LibraryItem[]>([])
  const { moving, ...moveTo } = useMediaMoveTo(opts)

  function onItemDragStart(item: LibraryItem, e: DragEvent) {
    const set = effectiveTargets(item, opts.selection.isSelected, opts.selection.selectedItems.value)
    if (!opts.canMoveTargets(set)) {
      e.preventDefault()
      return
    }
    dragged.value = set
    if (!e.dataTransfer) return
    e.dataTransfer.setData('application/x-kestrel-media', '1')
    e.dataTransfer.setData(
      'text/plain',
      set.map((i) => (i.type === 'file' ? i.file.filename : i.folder.path)).join('\n'),
    )
    e.dataTransfer.effectAllowed = 'copyMove'
  }

  function onItemDragEnd() {
    dragged.value = []
  }

  function latest(item: LibraryItem): LibraryItem {
    const file = item.type === 'file' ? opts.files().find(({ id }) => id === item.file.id) : undefined
    return file === undefined ? item : { type: 'file', file }
  }

  const dnd = useMediaDnd({
    currentFolder: opts.currentFolder,
    onDrop: opts.onDrop,
    draggedItems: () => dragged.value.map(toOpItem),
    onMove: (_items, dest) => {
      moveTo.drop(dragged.value.map(latest), dest)
    },
  })

  return { ...dnd, onItemDragStart, onItemDragEnd, moving, moveTo }
}
