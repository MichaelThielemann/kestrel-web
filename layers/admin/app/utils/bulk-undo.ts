import type { BulkJob } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import type { Question } from '../composables/useConfirmQuestion'
import { worksOnFiles } from './bulk-files'
import { isUnderWay } from './bulk-jobs'
import type { BatchDeleteReport } from './collection-ops'
import { trashComesBack, type TrashComesBack } from './collection-trash'
import { returnWarning } from './trash-draft'

/** Whether what a job deleted can be restored as a whole: it ended, moves entries of `collection` to the trash, and the caller may restore there. */
export function isReversible(job: BulkJob, collection: AdminCollection | undefined): boolean {
  if (job.action !== 'delete' || worksOnFiles(job) || isUnderWay(job)) return false
  return collection?.capabilities.trash !== undefined && collection.bulk?.restore !== undefined
}

/** The button that undoes a job; it names the delete where the text beside it says that the job did not run to its end. */
export const undoLabel = (t: Translate, job: Pick<BulkJob, 'state'>): string =>
  t(job.state === 'finished' ? 'bulkJob.undo' : 'bulkJob.undoDelete')

const mayBePublic = ({ workflow, routed }: AdminCollection): boolean => workflow !== undefined || routed

/** How many of `count` entries about to be deleted are public, by the check before it; `undefined` where that is not known. */
export function publicBefore(
  collection: AdminCollection | undefined,
  report: Pick<BatchDeleteReport, 'offline' | 'unknownState'> | null,
  count: number,
): number | undefined {
  if (collection === undefined) return undefined
  if (collection.workflow === undefined) return collection.routed ? count : 0
  return report === null || (report.unknownState ?? 0) > 0 ? undefined : (report.offline ?? 0)
}

/** Whether the undo of a delete can make entries public again. `live` is how many of them were public, where that is known. */
export const makesPublic = (collection: AdminCollection, live: number | undefined): boolean =>
  live !== 0 && mayBePublic(collection)

function publicAgain(t: Translate, comesBack: TrashComesBack, live: number, n: number): string {
  if (live === n)
    return returnWarning(
      t,
      Array.from({ length: n }, () => ({ comesBack })),
    )
  return t(`bulkJob.undo.${comesBack}Of_${live === 1 ? 'one' : 'other'}`, { live, n })
}

/** The question before the undo of a delete that `makesPublic`; `n` is how many entries come back. */
export function undoQuestion(
  t: Translate,
  job: Pick<BulkJob, 'total'>,
  n: number,
  collection: AdminCollection,
  live: number | undefined,
): Question {
  const comesBack = trashComesBack(collection.transitions, collection.workflow)
  const warning = [
    live !== undefined && n === job.total ? publicAgain(t, comesBack, live, n) : t(`bulkJob.undo.${comesBack}`),
    ...(collection.workflow !== undefined && comesBack !== 'draft' ? [t('trash.restoreDialog.emptyNote')] : []),
  ]
  return {
    title: t('trash.restoreDialog.title', { n }),
    warning,
    confirm: n === 1 ? t('trash.restore') : t('trash.restoreEntries', { n }),
    harmless: true,
  }
}
