import { computed } from 'vue'
import { canDeleteTargets, canMoveTargets, canRenameTarget, type MediaTarget } from '../utils/media-capabilities'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { MEDIA_TEXTS } from '../utils/media-meta'

/** Media pipelines gated one by one, so a role missing just one of them keeps the rest of the library usable. With the media trash composed on the site, deleting means moving to the trash: `canDeleteFile` and `canDeleteFolder` follow `trashMedia` and `trashMediaFolder`, and a role that may not reach them gets no delete at all rather than the final one. */
export function useMediaCapabilities() {
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { seesMediaField } = useSeenFields()
  const trash = computed(() => schema.value?.mediaTrash === true)

  const seesEveryFile = computed(
    () => capabilities.has('listMedia') && (!trash.value || capabilities.has('listMediaTrash')),
  )

  const canUpload = computed(() => capabilities.has('uploadMedia'))
  const canCreateFolder = computed(() => capabilities.has('createMediaFolder'))
  const canDeleteFile = computed(() => capabilities.has(trash.value ? 'trashMedia' : 'deleteMedia'))
  const canDeleteFolder = computed(() => capabilities.has(trash.value ? 'trashMediaFolder' : 'deleteMediaFolder'))
  const canEditFile = computed(
    () => capabilities.has('updateMedia') && ['filename', 'provenance', ...MEDIA_TEXTS].some(seesMediaField),
  )
  const canRenameFile = computed(() => capabilities.has('updateMedia') && seesMediaField('filename'))
  const canMoveFile = computed(() => capabilities.has('updateMedia') && seesMediaField('folder'))
  const canRenameFolder = computed(() => capabilities.has('renameMediaFolder'))
  const canMove = computed(() => canMoveFile.value || canRenameFolder.value)

  const flags = () => ({
    canDeleteFile: canDeleteFile.value,
    canDeleteFolder: canDeleteFolder.value,
    canRenameFile: canRenameFile.value,
    canMoveFile: canMoveFile.value,
    canRenameFolder: canRenameFolder.value,
  })

  return {
    trash,
    /** Whether a file in neither the library nor the trash is known not to exist: the account may look into both. */
    seesEveryFile,
    canUpload,
    canCreateFolder,
    canDeleteFile,
    canDeleteFolder,
    /** Whether some of what a file dialog edits may be saved: the name, the texts or the origin. */
    canEditFile,
    canRenameFile,
    canMoveFile,
    canRenameFolder,
    canMove,
    canDeleteTargets: (targets: readonly MediaTarget[]) => canDeleteTargets(targets, flags()),
    canRenameTarget: (target: MediaTarget) => canRenameTarget(target, flags()),
    canMoveTargets: (targets: readonly MediaTarget[]) => canMoveTargets(targets, flags()),
  }
}
