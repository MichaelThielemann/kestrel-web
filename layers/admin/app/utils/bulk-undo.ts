import type { BulkJob } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import type { Question } from '../composables/useConfirmQuestion'
import { worksOnFiles } from './bulk-files'
import { isUnderWay } from './bulk-jobs'
import type { BatchDeleteReport } from './collection-ops'
import { trashComesBack } from './collection-trash'

/** Whether what a job deleted can be restored as a whole: it moved entries of `collection` to the trash, and the caller may restore there. */
export function isUndoable(job: BulkJob, collection: AdminCollection | undefined): boolean {
  if (job.action !== 'delete' || worksOnFiles(job) || isUnderWay(job) || job.done === 0) return false
  return collection?.capabilities.trash !== undefined && collection.bulk?.restore !== undefined
}

const mayBePublic = ({ workflow, routed }: AdminCollection): boolean => workflow !== undefined || routed

/** How many of `count` entries about to be deleted are public, by the check before it; `undefined` where that is not known. */
export function publicBefore(collection: AdminCollection | undefined, report: Pick<BatchDeleteReport, 'offline' | 'unknownState'> | null, count: number): number | undefined {
  if (collection === undefined) return undefined
  if (collection.workflow === undefined) return collection.routed ? count : 0
  return report === null || (report.unknownState ?? 0) > 0 ? undefined : report.offline ?? 0
}

/** The question before the undo of a delete; `null` where nothing it restores would be public again. `live` is how many of the entries were public, where that is known. */
export function undoQuestion(t: Translate, job: BulkJob, collection: AdminCollection, live: number | undefined): Question | null {
  if (live === 0 || !mayBePublic(collection)) return null
  const comesBack = trashComesBack(collection.transitions, collection.workflow)
  const counted = live !== undefined && job.done === job.total
  const text = [
    ...(counted ? [t('bulkJob.undo.wasPublic', { n: live })] : []),
    t(`bulkJob.undo.${comesBack}`),
    ...(collection.workflow !== undefined && comesBack !== 'draft' ? [t('trash.restoreDialog.emptyNote')] : []),
  ].join(' ')
  return { title: t('trash.restoreDialog.title', { n: job.done }), text, confirm: t('trash.restore'), harmless: true }
}
