import { ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { useMediaJobs } from '#kestrel-admin/composables/useMediaJobs'
import { useMediaMove, type MovedItem } from '#kestrel-admin/composables/useMediaMove'
import type { LibraryItem } from '../utils/library'
import { effectiveTargets, resolveFileTargets, toOpItem, type OpItem } from '../utils/ops'
import type { MediaTarget } from '../utils/media-capabilities'
import { useMediaDnd, type DropResult } from './useMediaDnd'
import type { MediaSelection } from './useMediaSelection'

export interface UseMediaLibraryDragOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  selection: MediaSelection
  /** The files listed, with the versions a job moves them from. */
  files: () => MediaItem[]
  currentFolder: () => string
  canMoveTargets: (targets: readonly MediaTarget[]) => boolean
  onDrop: (result: DropResult) => void
}

/** Drag and drop in the media library: dragging a selected tile drags the listed selection, dropping on a folder moves it, many files as a job of the server, and dropped files go to `onDrop`. `moving` has what a move from the browser did not get done. */
export function useMediaLibraryDrag(opts: UseMediaLibraryDragOptions) {
  const draggedItems = ref<OpItem[]>([])
  const jobs = useMediaJobs()

  function onItemDragStart(item: LibraryItem, e: DragEvent) {
    const set = effectiveTargets(item, opts.selection.isSelected, opts.selection.selectedItems.value)
    if (!opts.canMoveTargets(set)) { e.preventDefault(); return }
    draggedItems.value = set.map(toOpItem)
    if (!e.dataTransfer) return
    e.dataTransfer.setData('application/x-kestrel-media', '1')
    e.dataTransfer.setData('text/plain', set.map((i) => (i.type === 'file' ? i.file.filename : i.folder.path)).join('\n'))
    e.dataTransfer.effectAllowed = 'copyMove'
  }

  function onItemDragEnd() { draggedItems.value = [] }

  const moving = useMediaMove({ deps: opts.deps, ops: opts.ops, refresh: opts.refresh, links: opts.selection.mode === 'library' })

  function named(item: OpItem): MovedItem {
    return { item, name: item.type === 'folder' ? item.path.slice(item.path.lastIndexOf('/') + 1) : resolveFileTargets([item], opts.files())[0]?.filename ?? opts.deps.t('bulkJob.files.unnamed') }
  }

  async function moveRest(started: Promise<boolean>, folders: MovedItem[], dest: string): Promise<void> {
    opts.ops.setBusy(true)
    const running = await started.finally(() => opts.ops.setBusy(false))
    if (running) {
      if (opts.selection.mode === 'library') opts.selection.clear()
      if (folders.length > 0) await moving.move(folders, dest)
      return
    }
    const failure = jobs.failure.value
    if (failure !== null) (failure.refused ? opts.deps.toast.warning ?? opts.deps.toast.error : opts.deps.toast.error)(failure.text)
  }

  const dnd = useMediaDnd({
    currentFolder: opts.currentFolder,
    onDrop: opts.onDrop,
    draggedItems: () => draggedItems.value,
    onMove: (opItems, dest) => {
      if (!opts.canMoveTargets(opItems)) return
      const files = opItems.filter((item) => item.type === 'file')
      const started = jobs.move(files.map((item) => resolveFileTargets([item], opts.files())[0] ?? { id: item.id, filename: item.id }), dest)
      if (started === null) void moving.move(opItems.map(named), dest)
      else void moveRest(started, opItems.filter((item) => item.type === 'folder').map(named), dest)
    },
  })

  return { ...dnd, onItemDragStart, onItemDragEnd, moving }
}
