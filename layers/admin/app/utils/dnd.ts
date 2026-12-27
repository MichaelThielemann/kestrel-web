import { joinFolder, safeFolderSegment } from './library'

export interface PendingUpload {
  file: File
  folder: string
}
export interface FolderRename {
  from: string
  to: string
  merged?: boolean
}
export interface WalkResult {
  uploads: PendingUpload[]
  dirs: string[]
  renamed: FolderRename[]
  origins: Record<string, string[]>
  emptyName?: string
}

export interface DirectoryReaderLike {
  readEntries(success: (entries: EntryLike[]) => void, error?: (e: unknown) => void): void
}
export interface EntryLike {
  isFile: boolean
  isDirectory: boolean
  name: string
  file?(success: (file: File) => void, error?: (e: unknown) => void): void
  createReader?(): DirectoryReaderLike
}

export function readAllEntries(reader: DirectoryReaderLike): Promise<EntryLike[]> {
  return new Promise((resolve, reject) => {
    const all: EntryLike[] = []
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all)
        all.push(...batch)
        next()
      }, reject)
    next()
  })
}

function entryFile(entry: EntryLike): Promise<File> {
  return new Promise((resolve, reject) => entry.file!((f) => resolve(f), reject))
}

function markMerged(renamed: FolderRename[], from: string, to: string): void {
  const known = renamed.find((r) => r.from === from && r.to === to)
  if (known) known.merged = true
  else renamed.push({ from, to, merged: true })
}

export async function walkEntry(entry: EntryLike, base: string, out: WalkResult): Promise<void> {
  if (entry.isFile) {
    out.uploads.push({ file: await entryFile(entry), folder: base })
  } else if (entry.isDirectory && entry.createReader) {
    const segment = safeFolderSegment(entry.name, out.emptyName)
    if (segment !== entry.name && !out.renamed.some((r) => r.from === entry.name && r.to === segment))
      out.renamed.push({ from: entry.name, to: segment })
    const dir = joinFolder(base, segment)
    const names = (out.origins[dir] ??= [])
    if (!names.includes(entry.name)) names.push(entry.name)
    if (names.length > 1) for (const from of names) markMerged(out.renamed, from, segment)
    if (!out.dirs.includes(dir)) out.dirs.push(dir)
    for (const child of await readAllEntries(entry.createReader())) await walkEntry(child, dir, out)
  }
}

interface DataTransferLike {
  items?: ArrayLike<{ webkitGetAsEntry?(): EntryLike | null }> | null
  files?: ArrayLike<File> | null
}

/** `emptyName` names a dropped folder whose own name leaves nothing usable. */
export async function extractUploads(dt: DataTransferLike, base: string, emptyName?: string): Promise<WalkResult> {
  const out: WalkResult = { uploads: [], dirs: [], renamed: [], origins: {}, emptyName }

  const entries = (dt.items ? Array.from(dt.items) : [])
    .map((it) => it.webkitGetAsEntry?.() ?? null)
    .filter((e): e is EntryLike => !!e)
  if (entries.length) {
    for (const entry of entries) await walkEntry(entry, base, out)
  } else {
    for (const file of Array.from(dt.files ?? [])) out.uploads.push({ file, folder: base })
  }
  return out
}

export function selectEmptyFolders(uploads: PendingUpload[], dirs: string[]): string[] {
  const covered = new Set<string>()
  for (const u of uploads) {
    const segs = u.folder.split('/').filter(Boolean)
    for (let i = 1; i <= segs.length; i++) covered.add(segs.slice(0, i).join('/'))
  }
  const empty = dirs.filter((d) => d && !covered.has(d))
  return empty.filter((d) => !empty.some((o) => o !== d && o.startsWith(`${d}/`)))
}
