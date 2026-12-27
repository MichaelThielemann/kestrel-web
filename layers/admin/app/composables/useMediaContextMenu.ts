import { ref, computed } from 'vue'
import type { LibraryItem } from '../utils/library'
import {
  resolveTargetItem,
  effectiveTargets,
  toOpItem,
  buildMenuItems,
  type MenuItemSpec,
  type OpItem,
} from '../utils/ops'

export function useMediaContextMenu(opts: {
  items: () => LibraryItem[]
  isSelected: (i: LibraryItem) => boolean
  /** Everything an action on a selected item takes along. */
  selected: () => LibraryItem[]
  select: (i: LibraryItem) => void
  onDelete: (items: OpItem[]) => void
  onRename: (item: LibraryItem) => void
  onMove: (items: LibraryItem[]) => void
  canRename: (item: LibraryItem) => boolean
  canMove: (items: LibraryItem[]) => boolean
  canDelete: (items: LibraryItem[]) => boolean
}) {
  const targets = ref<LibraryItem[]>([])

  const menuItems = computed<MenuItemSpec[]>(() =>
    buildMenuItems({
      targetCount: targets.value.length,
      canRename: targets.value.length === 1 && targets.value[0] !== undefined && opts.canRename(targets.value[0]),
      canMove: opts.canMove(targets.value),
      canDelete: opts.canDelete(targets.value),
    }),
  )

  function onContextMenu(e: MouseEvent) {
    const all = opts.items()
    const target = resolveTargetItem(e.target instanceof Element ? e.target : null, all)
    if (!target) {
      targets.value = []
      e.preventDefault?.()
      e.stopPropagation?.()
      return
    }
    targets.value = effectiveTargets(target, opts.isSelected, opts.selected())
    if (!opts.isSelected(target)) opts.select(target)
  }

  function onSelect(value: string) {
    if (value === 'delete') {
      opts.onDelete(targets.value.map(toOpItem))
      return
    }
    if (value === 'move') {
      opts.onMove(targets.value)
      return
    }
    const [only, ...rest] = targets.value
    if (value === 'rename' && only && rest.length === 0) opts.onRename(only)
  }

  return { targets, menuItems, onContextMenu, onSelect }
}
