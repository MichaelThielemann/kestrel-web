import type { ReferenceTo } from '#kestrel-admin/types/api'
import { itemReason } from '../actions/steps/notify'
import type { EachItemResult, Translate } from '../actions/types'
import { errorIdPart, isAnsweredRefusal, unwordedAnswer } from './api-failure'
import { partsOf, technicalOf, type DisplayText, type FailureParts } from './display-text'
import { reasonText, seesServerDetail } from './reason-text'
import { referrersOf } from './references'
import { isMountOnlyReferrer } from './referrer-label'
import { isVersionUnknown } from './save-conflict'
import { serverReasonKeys } from './server-reasons'

/** An entry a run over several failed on. */
export interface EntryFailure {
  id: string
  reason: DisplayText
  /** Whether running it again can go through. */
  triable: boolean
  /** The change is stored and what failed came after it. */
  written?: boolean
  /** The records whose references keep the entry. */
  refs?: readonly ReferenceTo[]
  /** The entry no longer exists. */
  gone?: boolean
}

/** A failed entry as its row in the result shows it. */
export interface ResultRow extends EntryFailure {
  name: string
  /** Where the entry opens. */
  to?: string
}

/** Whether running a failed entry again can go through: not after a refusal, and not where the change is stored already. */
export const isTriable = (item: EachItemResult<unknown>): boolean => item.written !== true && item.code !== 'NOT_FOUND' && !isVersionUnknown(item) && (item.retryable === true || !isAnsweredRefusal(item))

const ofJob = (item: EachItemResult<unknown>): boolean => {
  const reason = item.details?.reason
  return item.step === undefined && reason !== undefined && serverReasonKeys('bulkEntry', reason).cause !== 'reason.unrecognised'
}

const unexpected = (t: Translate, item: EachItemResult<unknown>): FailureParts => unwordedAnswer(t, item.message ?? '', t('list.entryFailed'))

function withoutIds(text: DisplayText): FailureParts {
  const { technical: _, ...parts } = partsOf(text)
  const shown = technicalOf(text).filter((part) => part.errorId === undefined || seesServerDetail())
  return shown.length ? { ...parts, technical: shown } : parts
}

function withId(t: Translate, item: EachItemResult<unknown>, said: FailureParts): FailureParts {
  const id = !seesServerDetail() || (isAnsweredRefusal(item) && !said.unworded) ? undefined : errorIdPart(t, item)
  return id === undefined || said.technical?.some((part) => part.errorId !== undefined) ? said : { ...said, technical: [...(said.technical ?? []), id] }
}

/**
 * Why an entry of a run failed and what to do about it, the same for one the browser sent and for one of a job. The
 * server's own text and the id of the run are for accounts that may manage the system.
 */
export const resultReason = (t: Translate, item: EachItemResult<unknown>): FailureParts => withId(t, item, causeOf(t, item))

function causeOf(t: Translate, item: EachItemResult<unknown>): FailureParts {
  if (ofJob(item)) return reasonText(t, { step: 'bulkEntry', details: item.details }) ?? unexpected(t, item)
  if (item.written === true) return { message: t('list.entryWritten'), fix: t(seesServerDetail() ? 'list.entryWritten.adminFix' : 'list.entryWritten.fix') }
  if (item.code === 'NOT_FOUND') return { message: t('list.entryGone'), fix: t('list.entryGone.fix') }
  const refs = referrersOf(item.details)
  if (refs.length > 0 && refs.every(isMountOnlyReferrer)) return { message: t('reason.site.mount'), fix: t('reason.site.mount.fix') }
  const said = withoutIds(itemReason(t, item))
  if (refs.length > 0) return { ...said, fix: t('list.referenced.fix') }
  if (said.fix !== undefined || said.unworded) return said
  if (item.reached === false) return { ...said, fix: t('list.entryUnreached.fix') }
  if (item.status === 403) return { ...said, fix: t('list.forbidden.fix') }
  if (isAnsweredRefusal(item) && item.retryable !== true) return said
  if (item.retryable === true) return { ...said, message: t('list.entryBusy'), fix: t('list.entryBusy.fix') }
  return unexpected(t, item)
}

/** The failure of an entry, with `reason` as the result words it. */
export function entryFailure(item: EachItemResult<unknown>, reason: DisplayText): EntryFailure {
  const refs = referrersOf(item.details)
  return {
    id: item.id, reason, triable: isTriable(item),
    ...(item.written === true ? { written: true } : {}), ...(refs.length > 0 ? { refs } : {}), ...(item.code === 'NOT_FOUND' ? { gone: true } : {}),
  }
}
