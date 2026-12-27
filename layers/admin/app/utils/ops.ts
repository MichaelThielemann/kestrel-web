import type { MediaItem } from '#kestrel-admin/types/api'
import type { LibraryItem } from './library'

export type OpItem = { type: 'file'; id: string } | { type: 'folder'; path: string }

export interface MenuItem {
  label: string
  value: string
  danger?: boolean
  disabled?: boolean
}

/** An entry of the context menu; `labelKey` takes `what` where it is about several targets. */
export interface MenuItemSpec {
  labelKey: string
  value: string
  icon: 'pencil' | 'folder-input' | 'trash'
  danger?: boolean
}

export function toOpItem(item: LibraryItem): OpItem {
  return item.type === 'folder' ? { type: 'folder', path: item.folder.path } : { type: 'file', id: item.file.id }
}

/** The key an item goes by, the same as `itemKey` gives the listed one. */
export const opItemKey = (item: OpItem): string => (item.type === 'file' ? `file:${item.id}` : `folder:${item.path}`)

export function resolveFileTargets(targets: OpItem[], viewItems: MediaItem[]): MediaItem[] {
  const out: MediaItem[] = []
  for (const t of targets) {
    if (t.type !== 'file') continue
    const item = viewItems.find((i) => i.id === t.id)
    if (item) out.push(item)
  }
  return out
}

export function resolveTargetItem(el: Element | null, items: LibraryItem[]): LibraryItem | null {
  const fileEl = el?.closest('[data-file-id]')
  if (fileEl) {
    const id = fileEl.getAttribute('data-file-id')
    return items.find((i) => i.type === 'file' && i.file.id === id) ?? null
  }
  const folderEl = el?.closest('[data-drop-folder]')
  if (folderEl) {
    const path = folderEl.getAttribute('data-drop-folder')
    return items.find((i) => i.type === 'folder' && i.folder.path === path) ?? null
  }
  return null
}

export function effectiveTargets(
  clicked: LibraryItem,
  isSelected: (i: LibraryItem) => boolean,
  selected: LibraryItem[],
): LibraryItem[] {
  return isSelected(clicked) ? selected : [clicked]
}

export function buildMenuItems(ctx: {
  targetCount: number
  canRename: boolean
  canMove?: boolean
  canDelete: boolean
}): MenuItemSpec[] {
  if (ctx.targetCount === 0) return []
  const items: MenuItemSpec[] = []
  if (ctx.targetCount === 1 && ctx.canRename)
    items.push({ labelKey: 'media.menu.rename', value: 'rename', icon: 'pencil' })
  if (ctx.canMove)
    items.push({
      labelKey: ctx.targetCount === 1 ? 'media.menu.move' : 'media.menu.moveWhat',
      value: 'move',
      icon: 'folder-input',
    })
  if (ctx.canDelete)
    items.push({
      labelKey: ctx.targetCount === 1 ? 'media.menu.delete' : 'media.menu.deleteWhat',
      value: 'delete',
      icon: 'trash',
      danger: true,
    })
  return items
}
