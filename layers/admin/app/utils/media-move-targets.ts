import { parentFolder, type LibraryItem } from './library'

const holds = (folder: string, path: string) => path === folder || path.startsWith(`${folder}/`)

/** Whether a move to the folder `dest` (empty for the top level) changes where `item` is. */
export function goesTo(item: LibraryItem, dest: string): boolean {
  return item.type === 'file'
    ? item.file.folder !== dest
    : parentFolder(item.folder.path) !== dest && !holds(item.folder.path, dest)
}

/** Whether `items` could move somewhere if one of the folders among them were left out. */
export function foldersInTheWay(items: readonly LibraryItem[], folders: readonly string[]): boolean {
  return items.some(
    (left) =>
      left.type === 'folder' &&
      moveTargets(
        items.filter((item) => item !== left),
        folders,
      ).length > 0,
  )
}

/** The folders something of `items` can move to, the top level first; none that lies in one of the items. */
export function moveTargets(items: readonly LibraryItem[], folders: readonly string[]): string[] {
  return ['', ...folders].filter(
    (dest) =>
      items.some((item) => goesTo(item, dest)) &&
      !items.some((item) => item.type === 'folder' && holds(item.folder.path, dest)),
  )
}
