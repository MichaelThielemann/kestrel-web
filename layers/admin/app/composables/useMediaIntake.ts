import { ref, type Ref } from 'vue'
import type { Provenance } from '#kestrel-admin/types/api'
import { createFolder } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { joinFolder } from '../utils/library'
import type { DisplayText } from '../utils/display-text'
import type { FolderRename, PendingUpload } from '../utils/dnd'
import type { DropResult } from './useMediaDnd'
import { runAction } from '#kestrel-core/app/utils/actions'

export interface UseMediaIntakeOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  folder: Ref<string>
  /** A listing error; nothing is added while it stands. */
  error: Ref<DisplayText | null>
  canUpload: () => boolean
  canCreateFolder: () => boolean
  /** Whether the library already holds the folder `path`. */
  folderExists: (path: string) => boolean
  ensureUploadLimit: () => Promise<unknown>
  enqueueUploads: (pending: PendingUpload[], provenance: Provenance) => Promise<unknown>
  /** Whether a picked or dropped file may be uploaded here; the others are left out and named in `uploadRefusal`. Absent: every file. */
  accepts?: (file: File) => boolean
}

/** The picked or dropped files left out of the last upload because of their type. */
export interface UploadRefusal {
  /** Grows with each refusal, so a new one is shown as a new notice. */
  id: number
  names: string[]
  /** Whether the matching files of the same choice went on to the upload dialog, which takes the focus. */
  quiet: boolean
}

/** What adds to the media library: the upload confirmation for picked or dropped files, new folders, and dropped folder trees. */
export function useMediaIntake(opts: UseMediaIntakeOptions) {
  const uploadOpen = ref(false)
  const newFolderOpen = ref(false)
  const pendingUploads = ref<PendingUpload[]>([])
  const renamedFolders = ref<FolderRename[]>([])
  const existingFolders = ref<string[]>([])
  const uploadRefusal = ref<UploadRefusal | null>(null)
  let refusals = 0

  function queueUploads(offered: PendingUpload[], renamed: FolderRename[] = [], existing: string[] = []) {
    if (opts.error.value || !offered.length || !opts.canUpload()) return
    const accepts = opts.accepts
    const pending = accepts ? offered.filter((upload) => accepts(upload.file)) : offered
    const names = offered.filter((upload) => !pending.includes(upload)).map((upload) => upload.file.name)
    uploadRefusal.value = names.length ? { id: ++refusals, names, quiet: pending.length > 0 } : null
    if (!pending.length) return
    void opts.ensureUploadLimit()
    pendingUploads.value = pending
    renamedFolders.value = renamed
    existingFolders.value = existing.filter((dir) => pending.some((upload) => upload.folder === dir || upload.folder.startsWith(`${dir}/`)))
    uploadOpen.value = true
  }

  function onUpload(files: File[]) {
    queueUploads(files.map((file) => ({ file, folder: opts.folder.value })))
  }

  function onConfirmUpload(provenance: Provenance) {
    uploadOpen.value = false
    const pending = pendingUploads.value
    pendingUploads.value = []
    void opts.enqueueUploads(pending, provenance)
  }

  function onUploadOpen(open: boolean) {
    if (open) return
    uploadOpen.value = false
    pendingUploads.value = []
    renamedFolders.value = []
    existingFolders.value = []
  }

  function openNewFolder() {
    opts.ops.setError?.(null)
    newFolderOpen.value = true
  }

  function clearFolderError() {
    opts.ops.setError?.(null)
  }

  async function addFolder(path: string): Promise<boolean> {
    const r = await runAction(createFolder, { deps: opts.deps, path, ops: opts.ops, refresh: opts.refresh })
    toastUnexpected(opts.deps, r)
    return r.ok
  }

  async function onCreateFolder(name: string) {
    if (opts.error.value || !opts.canCreateFolder()) return
    if (await addFolder(joinFolder(opts.folder.value, name))) newFolderOpen.value = false
  }

  async function onDropResult({ uploads, folders, renamed, dirs }: DropResult) {
    if (opts.error.value) return
    if (folders.length && !opts.canCreateFolder()) return
    const existing = dirs.filter(opts.folderExists)
    for (const path of folders) {
      if (!(await addFolder(path))) return
    }
    queueUploads(uploads, renamed, existing)
  }

  function dismissRefusal() { uploadRefusal.value = null }

  return { uploadOpen, newFolderOpen, pendingUploads, renamedFolders, existingFolders, uploadRefusal, dismissRefusal, openNewFolder, clearFolderError, onUpload, onConfirmUpload, onUploadOpen, onCreateFolder, onDropResult }
}
