import { computed } from 'vue'
import type { LibraryItem } from '../utils/library'
import { itemCountLabel } from '../utils/media-removal'
import { toOpItem, type OpItem } from '../utils/ops'
import type { MediaSelection, MediaSelectionMode } from './useMediaSelection'
import type { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { useMediaContextMenu } from '#kestrel-admin/composables/useMediaContextMenu'
import { useT } from '#kestrel-admin/composables/useT'

export interface UseMediaLibraryMenusOptions {
  mode: MediaSelectionMode
  items: () => LibraryItem[]
  selection: Pick<MediaSelection, 'isSelected' | 'select' | 'selectedItems'>
  caps: Pick<
    ReturnType<typeof useMediaCapabilities>,
    'canRenameTarget' | 'canMoveTargets' | 'canDeleteTargets' | 'canDeleteFile'
  >
  onDelete: (targets: OpItem[]) => void
  onRename: (item: LibraryItem) => void
  onMove: (items: LibraryItem[]) => void
}

/** The menus of the media library: the context menu, in words, and the "…" menu of each tile in a single pick, whose only entry deletes that file. */
export function useMediaLibraryMenus(opts: UseMediaLibraryMenusOptions) {
  const { t } = useT()
  const { targets, menuItems, onContextMenu, onSelect } = useMediaContextMenu({
    items: opts.items,
    isSelected: opts.selection.isSelected,
    selected: () => opts.selection.selectedItems.value,
    select: (item) => {
      if (opts.mode === 'library') opts.selection.select(item)
    },
    onDelete: opts.onDelete,
    onRename: opts.onRename,
    onMove: opts.onMove,
    canMove: (targets) => opts.mode === 'library' && opts.caps.canMoveTargets(targets),
    canRename: (item) => opts.caps.canRenameTarget(item),
    canDelete: (targets) => opts.caps.canDeleteTargets(targets),
  })
  const what = computed(() => {
    const files = targets.value.filter(({ type }) => type === 'file').length
    const folders = targets.value.length - files
    return files > 0 && folders > 0
      ? t('media.menu.items', { n: targets.value.length })
      : itemCountLabel(t, files, folders)
  })
  const contextMenu = computed(() =>
    menuItems.value.map((s) => ({
      label: t(s.labelKey, { what: what.value }),
      value: s.value,
      icon: s.icon,
      ...(s.danger ? { danger: true } : {}),
    })),
  )

  const tileMenu = computed(() =>
    opts.mode === 'pick-single' && opts.caps.canDeleteFile.value
      ? [{ label: t('media.menu.delete'), value: 'delete', icon: 'trash' as const, danger: true }]
      : null,
  )
  function onTileMenu(item: LibraryItem, value: string) {
    if (value === 'delete') opts.onDelete([toOpItem(item)])
  }

  return { contextMenu, onContextMenu, onMenuSelect: onSelect, tileMenu, onTileMenu }
}
