import { ref, type Ref } from 'vue'
import type { Provenance } from '#kestrel-admin/types/api'
import { createFolder } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { sayFieldCorrected } from '#kestrel-admin/actions/steps/corrected'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { joinFolder } from '../utils/library'
import { fixOf, messageOf, technicalOf, type DisplayText } from '../utils/display-text'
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

const FOLDERS_NAMED = 3

/** The dropped folders that could not be created, as one text; `tone` is set when every one of them was refused. */
export interface FolderFailure {
  text: DisplayText
  tone?: 'warning'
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
  const folderFailure = ref<FolderFailure | null>(null)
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
    existingFolders.value = existing.filter((dir) =>
      pending.some((upload) => upload.folder === dir || upload.folder.startsWith(`${dir}/`)),
    )
    uploadOpen.value = true
  }

  function onUpload(files: File[]) {
    folderFailure.value = null
    queueUploads(files.map((file) => ({ file, folder: opts.folder.value })))
  }

  function onConfirmUpload(provenance: Provenance) {
    uploadOpen.value = false
    folderFailure.value = null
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

  async function addFolder(path: string, ops: BusyPort = opts.ops): Promise<boolean> {
    const r = await runAction(createFolder, { deps: opts.deps, path, ops, refresh: opts.refresh })
    toastUnexpected(opts.deps, r)
    return r.ok
  }

  function folderFailureOf(failures: readonly { name: string; text: DisplayText; tone?: 'warning' }[]): FolderFailure {
    const { t } = opts.deps
    const groups = new Map<string, string[]>()
    for (const { name, text } of failures)
      groups.set(messageOf(text), [...(groups.get(messageOf(text)) ?? []), t('list.outcomeName', { name })])
    const message = [...groups]
      .map(([reason, names]) => {
        const named = names.slice(0, FOLDERS_NAMED).join(', ')
        return t('list.outcomeGroup', {
          names:
            names.length > FOLDERS_NAMED
              ? t('list.outcomeMore', { names: named, n: names.length - FOLDERS_NAMED })
              : named,
          reason,
        })
      })
      .join(' ')
    const technical = failures.map((failure) => technicalOf(failure.text)).find((parts) => parts.length > 0)
    const fix = [...new Set(failures.flatMap((failure) => fixOf(failure.text) ?? []))].join(' ')
    return {
      text: technical || fix ? { message, ...(technical ? { technical } : {}), ...(fix ? { fix } : {}) } : message,
      ...(failures.every((failure) => failure.tone === 'warning') ? { tone: 'warning' as const } : {}),
    }
  }

  async function addDroppedFolders(paths: readonly string[]) {
    const failures: { name: string; text: DisplayText; tone?: 'warning' }[] = []
    opts.ops.setError?.(null)
    for (const path of paths) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      await addFolder(path, {
        ...opts.ops,
        setError: (text, tone) => {
          if (text !== null) failures.push({ name, text, tone })
        },
      })
    }
    if (failures.length) folderFailure.value = folderFailureOf(failures)
  }

  async function onCreateFolder(name: string, corrected?: string) {
    if (opts.error.value || !opts.canCreateFolder()) return
    if (!(await addFolder(joinFolder(opts.folder.value, name)))) return
    newFolderOpen.value = false
    sayFieldCorrected(opts.deps, opts.deps.t('media.folderName'), name, corrected)
  }

  async function onDropResult({ uploads, folders, renamed, dirs }: DropResult) {
    if (opts.error.value) return
    if (folders.length && !opts.canCreateFolder()) return
    const existing = dirs.filter(opts.folderExists)
    folderFailure.value = null
    await addDroppedFolders(folders)
    queueUploads(uploads, renamed, existing)
  }

  function dismissRefusal() {
    uploadRefusal.value = null
  }

  function dismissFolderFailure() {
    folderFailure.value = null
  }

  return {
    uploadOpen,
    newFolderOpen,
    pendingUploads,
    renamedFolders,
    existingFolders,
    folderFailure,
    uploadRefusal,
    dismissRefusal,
    dismissFolderFailure,
    openNewFolder,
    clearFolderError,
    onUpload,
    onConfirmUpload,
    onUploadOpen,
    onCreateFolder,
    onDropResult,
  }
}
