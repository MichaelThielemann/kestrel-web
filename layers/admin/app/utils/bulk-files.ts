import type { BulkJob } from '#kestrel-admin/types/api'
import type { EachItemResult, Translate } from '../actions/types'
import { failureDisplay, outcomeWords, withDetail } from './api-failure'
import type { BulkVerb } from './bulk-outcome'
import { isUnanswered, resultReason, withErrorId } from './bulk-result'
import { consentCause } from './delete-consent'
import { compactText, partsOf, withMessage, type DisplayText, type FailureParts } from './display-text'
import { seesServerDetail } from './reason-text'
import { referrersOf } from './references'

/** Whether a job works on the files of the media library and not on the entries of a collection. */
export const worksOnFiles = (job: Pick<BulkJob, 'collection'>): boolean => job.collection === 'media'

/** What a job does to files; `undefined` for an action this admin does not know. */
export function filesVerb({ action, body }: Pick<BulkJob, 'action' | 'body'>): BulkVerb | undefined {
  if (action === 'move') return { kind: 'move', folder: typeof body.folder === 'string' ? body.folder : '' }
  return action === 'delete' ? { kind: 'purge' } : undefined
}

function ownCause(t: Translate, item: EachItemResult<unknown>, purges: boolean): FailureParts | undefined {
  if (item.unknown === true) {
    const key = purges ? 'bulkJob.files.purgeUnknown' : 'bulkJob.files.moveUnknown'
    return { message: t(key), fix: t(`${key}.${item.retryable === true ? 'fix' : 'lookFix'}`) }
  }
  if (!purges && isUnanswered(item))
    return { message: t('bulkJob.files.moveUnanswered'), fix: t('bulkJob.files.moveUnknown.fix') }
  if (item.written === true)
    return {
      message: t('bulkJob.files.written'),
      fix: t(seesServerDetail() ? 'bulkJob.files.written.adminFix' : 'bulkJob.files.written.fix'),
    }
  if (item.code === 'NOT_FOUND')
    return purges
      ? { message: t('bulkJob.files.purgedBefore') }
      : { message: t('bulkJob.files.gone'), fix: t('bulkJob.files.gone.fix') }
  if (!purges && item.details?.reason === 'stale')
    return { message: t('bulkJob.files.stale'), fix: t('bulkJob.files.stale.fix') }
  return (
    consentCause(t, item.details) ??
    (referrersOf(item.details).length > 0
      ? { message: t('bulkJob.files.used'), fix: t('bulkJob.files.used.fix') }
      : undefined)
  )
}

/** Why a file of a job failed and what to do about it, as `resultReason` says it for an entry. */
export const fileReason = (t: Translate, item: EachItemResult<unknown>, verb: BulkVerb): FailureParts =>
  resultReason(t, item, ownCause(t, item, verb.kind === 'purge'))

function folderCause(t: Translate, item: EachItemResult<unknown>): FailureParts | undefined {
  if (isUnanswered(item))
    return { message: t('media.move.folderUnanswered'), fix: t('media.move.folderUnanswered.fix') }
  if (item.code === 'NOT_FOUND') return { message: t('media.move.folderGone'), fix: t('media.move.folderGone.fix') }
  const reason = item.details?.reason
  if (item.code !== 'CONFLICT' || (reason !== undefined && reason !== 'exists')) return undefined
  return { message: t('media.move.folderTaken'), fix: t('media.move.folderTaken.fix') }
}

/** Why a folder was not moved and what to do about it. */
export const folderReason = (t: Translate, item: EachItemResult<unknown>): FailureParts =>
  resultReason(t, item, folderCause(t, item))

/** Whether a final delete left a folder where it is because it is not empty, which is no error. */
export const isNotEmpty = (item: Pick<EachItemResult<unknown>, 'code' | 'details'>): boolean =>
  item.code === 'CONFLICT' && item.details?.reason === 'not-empty'

function deleteCause(
  t: Translate,
  item: EachItemResult<unknown>,
  kind: 'file' | 'folder',
  name: string,
): FailureParts | undefined {
  if (isUnanswered(item))
    return partsOf(
      failureDisplay(t, '', {
        ...item,
        write: true,
        outcome: outcomeWords(t, kind === 'folder' ? 'folderDelete' : 'fileDelete', { name }),
      }),
    )
  if (kind === 'file') return ownCause(t, item, true)
  return item.code === 'NOT_FOUND'
    ? { message: t('media.move.folderGone'), fix: t('media.move.folderGone.fix') }
    : undefined
}

/** Why the file or folder `name` was not deleted for good and what to do about it, as `resultReason` says it, with the error id for every account. */
export const deleteReason = (
  t: Translate,
  item: EachItemResult<unknown>,
  kind: 'file' | 'folder',
  name: string,
): FailureParts => withErrorId(t, item, resultReason(t, item, deleteCause(t, item, kind, name)))

/** `deleteReason` for a place that does not say yet what failed. */
export function deleteFailure(
  t: Translate,
  item: EachItemResult<unknown>,
  kind: 'file' | 'folder',
  name: string,
): DisplayText {
  const reason = compactText(deleteReason(t, item, kind, name))
  if (isUnanswered(item) || item.code === 'UNAUTHENTICATED' || partsOf(reason).silent) return reason
  const lead =
    kind === 'folder'
      ? t('media.folderDeleteFailed', { name })
      : t('media.deleteBlocked', { name, reason: t('media.remove.deleteFailed') })
  return withMessage(reason, (cause) => withDetail(t, lead, cause))
}
