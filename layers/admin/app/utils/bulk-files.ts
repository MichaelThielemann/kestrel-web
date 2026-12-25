import type { BulkJob } from '#kestrel-admin/types/api'
import type { EachItemResult, Translate } from '../actions/types'
import type { BulkVerb } from './bulk-outcome'
import { resultReason } from './bulk-result'
import type { FailureParts } from './display-text'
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
  if (item.written === true) return { message: t('bulkJob.files.written'), fix: t(seesServerDetail() ? 'bulkJob.files.written.adminFix' : 'bulkJob.files.written.fix') }
  if (item.code === 'NOT_FOUND') return purges ? { message: t('bulkJob.files.purgedBefore') } : { message: t('bulkJob.files.gone'), fix: t('bulkJob.files.gone.fix') }
  if (!purges && item.details?.reason === 'stale') return { message: t('bulkJob.files.stale'), fix: t('bulkJob.files.stale.fix') }
  return referrersOf(item.details).length > 0 ? { message: t('bulkJob.files.used'), fix: t('bulkJob.files.used.fix') } : undefined
}

/** Why a file of a job failed and what to do about it, as `resultReason` says it for an entry. */
export const fileReason = (t: Translate, item: EachItemResult<unknown>, verb: BulkVerb): FailureParts => resultReason(t, item, ownCause(t, item, verb.kind === 'purge'))
