import type { MediaFolder, MediaItem } from '#kestrel-admin/types/api'
import { correctFolder } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { transliterate } from '@michaelthielemann/kestrel-media-default/transliterate'

export interface LibraryFolder {
  path: string
  name: string
  count: number
}

export type LibraryItem = { type: 'folder'; folder: LibraryFolder } | { type: 'file'; file: MediaItem }

export function itemKey(item: LibraryItem): string {
  return item.type === 'folder' ? `folder:${item.folder.path}` : `file:${item.file.id}`
}

/** Where a file opens in the media library. */
export const fileInLibrary = (id: string): string => `/admin/media?file=${encodeURIComponent(id)}`

export const MEDIA_TYPE_FILTERS = ['all', 'image', 'video', 'other'] as const
export type MediaTypeFilter = (typeof MEDIA_TYPE_FILTERS)[number]

function isMediaTypeFilter(value: unknown): value is MediaTypeFilter {
  return MEDIA_TYPE_FILTERS.some((v) => v === value)
}

export function parseMediaTypeFilter(value: unknown): MediaTypeFilter {
  return isMediaTypeFilter(value) ? value : 'all'
}

export function computeRange(
  orderedKeys: string[],
  anchorKey: string,
  targetKey: string,
  current: Set<string>,
): Set<string> {
  const out = new Set(current)
  const t = orderedKeys.indexOf(targetKey)
  if (t < 0) return out
  const a = orderedKeys.indexOf(anchorKey)
  if (a < 0) {
    out.add(targetKey)
    return out
  }
  for (let i = Math.min(a, t); i <= Math.max(a, t); i++) {
    const key = orderedKeys[i]
    if (key !== undefined) out.add(key)
  }
  return out
}

const decimalFormats = new Map<string, Intl.NumberFormat>()

function oneDecimal(value: number, lang: string | undefined): string {
  if (lang === undefined) return value.toFixed(1)
  let format = decimalFormats.get(lang)
  if (format === undefined) {
    try {
      format = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    } catch {
      return value.toFixed(1)
    }
    decimalFormats.set(lang, format)
  }
  return format.format(value)
}

/** Sizes in B, KB and MB (1024 steps) with one decimal in the decimal separator of `lang`; without `lang` the decimal is a point. */
export function humanizeSize(bytes: number, lang?: string): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${oneDecimal(kb, lang)} KB`
  return `${oneDecimal(kb / 1024, lang)} MB`
}

const KNOWN_TYPE_LABELS: Readonly<Record<string, string>> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/msword': 'DOC',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.ms-powerpoint': 'PPT',
  'application/pdf': 'PDF',
  'application/zip': 'ZIP',
  'application/json': 'JSON',
  'image/jpeg': 'JPG',
  'image/svg+xml': 'SVG',
  'image/png': 'PNG',
  'image/gif': 'GIF',
  'image/webp': 'WEBP',
  'image/avif': 'AVIF',
  'video/mp4': 'MP4',
  'video/webm': 'WEBM',
  'audio/mpeg': 'MP3',
  'audio/wav': 'WAV',
  'text/plain': 'TXT',
  'text/csv': 'CSV',
}

/**
 * The short type of a file for people: the extension of its name in capitals (`DOCX`). A name without a usable
 * extension (no dot, only a leading or a trailing dot, or an extension that is not up to ten letters, digits, `-` or
 * `_`) falls back to the label of its media type when it is a common one (`image/svg+xml` is `SVG`), else to a short
 * plain subtype in capitals, else to `fallback`, the translated word for any file. A media type itself is never shown.
 */
export function typeLabel(file: { filename: string; contentType: string }, fallback: string): string {
  const dot = file.filename.lastIndexOf('.')
  const extension = dot > 0 ? file.filename.slice(dot + 1) : ''
  if (/^[A-Za-z0-9_-]{1,10}$/.test(extension)) return extension.toUpperCase()
  const essence = file.contentType.split(';')[0]!.trim().toLowerCase()
  const known = KNOWN_TYPE_LABELS[essence]
  if (known !== undefined) return known
  const subtype = essence.slice(essence.indexOf('/') + 1)
  return /^[a-z0-9]{1,5}$/.test(subtype) ? subtype.toUpperCase() : fallback
}

export function parentFolder(folder: string): string | null {
  if (folder === '') return null
  const i = folder.lastIndexOf('/')
  return i === -1 ? '' : folder.slice(0, i)
}

export function splitPathInput(input: string): { parent: string; fragment: string } {
  const i = input.lastIndexOf('/')
  return i === -1 ? { parent: '', fragment: input } : { parent: input.slice(0, i), fragment: input.slice(i + 1) }
}

export function joinFolder(...parts: string[]): string {
  return parts
    .flatMap((p) => p.split('/'))
    .filter(Boolean)
    .join('/')
}

export function displayFolderPath(folder: string): string {
  const clean = joinFolder(folder)
  return clean === '' ? '/' : `/${clean}/`
}

/** Where a file lives, for editors: the folder names joined by `›`, `rootLabel` for the top level. */
export function folderOrigin(folder: string, rootLabel: string): string {
  const names = joinFolder(folder).split('/').filter(Boolean)
  return names.length ? names.join(' › ') : rootLabel
}

export function commonFolder(folders: string[]): string {
  if (!folders.length) return ''
  const split = folders.map((f) => f.split('/').filter(Boolean))
  let prefix = split[0]!
  for (const segs of split.slice(1)) {
    let i = 0
    while (i < prefix.length && prefix[i] === segs[i]) i++
    prefix = prefix.slice(0, i)
    if (!prefix.length) break
  }
  return prefix.join('/')
}

export const FOLDER_SEGMENT = /^[A-Za-z0-9._-]+$/

export function isValidFolderName(name: string): boolean {
  return FOLDER_SEGMENT.test(name) && name !== '.' && name !== '..'
}

/** A valid folder name segment for any name a file manager delivers: transliterated, other characters turned into dashes, no leading or trailing dot or dash. A name that leaves nothing becomes `emptyName` when that is a valid folder name, else `folder`. */
export function safeFolderSegment(name: string, emptyName = 'folder'): string {
  const cleaned = transliterate(name)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/(?<![.-])[.-]+$/, '')
  if (cleaned !== '') return cleaned
  return isValidFolderName(emptyName) ? emptyName : 'folder'
}

/** A valid folder name derived from an invalid one (umlauts spelled out, spaces as dashes), or null when none results or the name is valid already. */
export function suggestFolderName(name: string): string | null {
  const suggestion = transliterate(correctFolder(name).value).replace(/\s+/g, '-')
  return suggestion !== name && isValidFolderName(suggestion) ? suggestion : null
}

export function folderCounts(list: MediaFolder[]): Map<string, number> {
  return new Map(list.map(({ folder, count }) => [folder, count]))
}

/** Whether there is a folder below `path`. */
export function holdsFolders(path: string, counts: ReadonlyMap<string, number>): boolean {
  for (const key of counts.keys()) if (key.startsWith(`${path}/`)) return true
  return false
}

export const folderIsEmpty = (path: string, counts: ReadonlyMap<string, number>): boolean =>
  (counts.get(path) ?? 0) === 0 && !holdsFolders(path, counts)

/** The tabindex of a roving tile or row: 0 for the active one, -1 for the rest, 0 for every one when there is no roving key. */
export function rovingTabindex(key: string, rovingKey: string | null | undefined): 0 | -1 {
  return rovingKey === undefined || key === rovingKey ? 0 : -1
}

/** The folders strictly below `path` whose subtree holds no file. */
export function emptyFoldersBelow(path: string, counts: Map<string, number>): string[] {
  return [...counts.keys()].filter((key) => key.startsWith(`${path}/`) && folderIsEmpty(key, counts))
}

export function childFolders(counts: Map<string, number>, parent: string): LibraryFolder[] {
  const out: LibraryFolder[] = []
  for (const [path, count] of counts) {
    if (parentFolder(path) !== parent) continue
    out.push({ path, name: path.slice(path.lastIndexOf('/') + 1), count })
  }
  return out
}

export interface FolderTreeRow {
  path: string
  name: string
  depth: number
  /** The files in the folder and in every folder below it. */
  total: number
  hasChildren: boolean
  expanded: boolean
  /** The position among the siblings, from 1. */
  position: number
  siblings: number
}

/** The folders on the way to `path`, top-most first, `path` excluded: `a/b/c` yields `a` and `a/b`. */
export function folderAncestors(path: string): string[] {
  const parts = path.split('/').filter(Boolean)
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** The files per folder including every folder below it, derived from the direct counts; a folder missing from `counts` that lies on the way to one counts as empty. */
export function folderSubtreeTotals(counts: ReadonlyMap<string, number>): Map<string, number> {
  const totals = new Map<string, number>()
  for (const [path, count] of counts) {
    for (const key of [...folderAncestors(path), path]) totals.set(key, (totals.get(key) ?? 0) + count)
  }
  return totals
}

/** The visible rows of the folder tree in reading order: the top-level folders, and below each one in `open` its subfolders, sorted by name. */
export function folderTreeRows(counts: ReadonlyMap<string, number>, open: ReadonlySet<string>): FolderTreeRow[] {
  const totals = folderSubtreeTotals(counts)
  const children = new Map<string, string[]>()
  for (const path of totals.keys()) {
    const parent = parentFolder(path) ?? ''
    children.set(parent, [...(children.get(parent) ?? []), path])
  }
  const rows: FolderTreeRow[] = []
  const walk = (parent: string, depth: number) => {
    const names = (children.get(parent) ?? []).sort((a, b) => a.localeCompare(b))
    names.forEach((path, i) => {
      const hasChildren = (children.get(path)?.length ?? 0) > 0
      const expanded = hasChildren && open.has(path)
      rows.push({
        path,
        name: path.slice(path.lastIndexOf('/') + 1),
        depth,
        total: totals.get(path) ?? 0,
        hasChildren,
        expanded,
        position: i + 1,
        siblings: names.length,
      })
      if (expanded) walk(path, depth + 1)
    })
  }
  walk('', 0)
  return rows
}

/** Whether an image's list entry carries an alternative text field that holds no text; an entry without the field is not judged. */
export function altTextMissing(file: { contentType: string; alt?: string | null }): boolean {
  return (
    file.contentType.startsWith('image/') &&
    'alt' in file &&
    (file.alt === null || file.alt === undefined || file.alt.trim() === '')
  )
}
