import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { refusalOf } from '../actions/collectionTrash'
import type { ActionDeps, EachItemResult } from '../actions/types'
import { isJobReason, resultReason } from './bulk-result'
import { refusedText } from './collection-trash'
import { partsOf, type FailureParts } from './display-text'

/** What the words for a refused row need to know of it and of its collection. */
export interface RestoredRow {
  item: Pick<CollectionTrashItem, 'kind' | 'fields'>
  fields: Record<string, SerializedField>
  definitions: readonly SerializedBlock[]
  /** Whether the collection has a workflow. */
  hasState: boolean
}

/** Why a job did not bring back a row of the trash, or not wholly, in the words of a restore from the trash view; `holderId` is the entry that has its address. */
export function restoreReason(deps: ActionDeps, failed: EachItemResult<unknown>, row: RestoredRow): { reason: FailureParts, holderId?: string } {
  const { t } = deps
  if (isJobReason(failed)) return { reason: resultReason(t, failed) }
  if (failed.written === true) return { reason: resultReason(t, failed, { message: t('trash.restoredWritten'), fix: t('trash.restoredWritten.fix') }) }
  const answer = new ApiError(failed.status ?? 0, failed.message ?? '', failed.code, failed.retryable, failed.runId, failed.step, failed.details)
  const { refusal, holderId, ...said } = refusalOf(deps, answer, row)
  if (refusal === 'other' && said.lines.length === 0) return { reason: resultReason(t, failed) }
  return { reason: resultReason(t, failed, partsOf(refusedText(t, refusal, { ...said, kind: row.item.kind }))), ...(holderId === undefined ? {} : { holderId }) }
}
