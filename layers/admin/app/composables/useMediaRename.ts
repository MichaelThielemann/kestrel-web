import { computed, onUnmounted, ref, watch } from 'vue'
import { renameMedia, type RenameTarget } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { sayFieldCorrected } from '#kestrel-admin/actions/steps/corrected'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { itemKey, joinFolder, parentFolder, type LibraryItem } from '../utils/library'
import { runAction } from '#kestrel-core/app/utils/actions'

export interface UseMediaRenameOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  canRename: (item: LibraryItem) => boolean
  /** The file whose name is being edited outside the dialog. */
  editedFile?: () => string | null
}

/** Rename dialog state for a file or a folder of the media library. What a rename corrected stays in a toast until the same name is edited again. */
export function useMediaRename(opts: UseMediaRenameOptions) {
  const renameOpen = ref(false)
  const renameTarget = ref<LibraryItem | null>(null)
  const renameName = computed(() => {
    const target = renameTarget.value
    if (!target) return ''
    return target.type === 'file' ? target.file.filename : target.folder.name
  })

  const renameParent = computed(() =>
    renameTarget.value?.type === 'folder' ? (parentFolder(renameTarget.value.folder.path) ?? '') : undefined,
  )

  let told: { key: string; toast: unknown } | null = null
  function closeTold(key: string) {
    if (told?.key !== key) return
    if (typeof told.toast === 'number') opts.deps.toast.dismiss?.(told.toast)
    told = null
  }
  onUnmounted(
    watch(
      () => opts.editedFile?.() ?? null,
      (id) => {
        if (id !== null) closeTold(`file:${id}`)
      },
    ),
  )

  function openRename(item: LibraryItem) {
    opts.ops.setError?.(null)
    closeTold(itemKey(item))
    renameTarget.value = item
    renameOpen.value = true
  }

  function closeRename() {
    renameOpen.value = false
    renameTarget.value = null
  }

  async function onConfirmRename(name: string, corrected?: string) {
    const target = renameTarget.value
    if (!target || !opts.canRename(target)) return
    const rtarget: RenameTarget =
      target.type === 'file'
        ? { kind: 'file-rename', id: target.file.id, filename: name }
        : { kind: 'folder-rename', path: target.folder.path, name }
    const r = await runAction(renameMedia, { deps: opts.deps, target: rtarget, ops: opts.ops, refresh: opts.refresh })
    toastUnexpected(opts.deps, r)
    if (!r.ok) return
    closeRename()
    const key =
      target.type === 'file' ? itemKey(target) : `folder:${joinFolder(parentFolder(target.folder.path) ?? '', name)}`
    told = {
      key,
      toast: sayFieldCorrected(
        opts.deps,
        opts.deps.t(target.type === 'file' ? 'mediaDetail.name' : 'media.folderName'),
        name,
        corrected,
      ),
    }
  }

  return { renameOpen, renameTarget, renameName, renameParent, openRename, closeRename, onConfirmRename }
}
