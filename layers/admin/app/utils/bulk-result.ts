import { itemReason } from '../actions/steps/notify'
import type { EachItemResult, Translate } from '../actions/types'
import {
  errorIdPart,
  isAnsweredRefusal,
  isHeldBack,
  isScopeTimeout,
  unwordedAnswer,
  lacksAnswer,
  proxyPart,
  isUnexpectedServerError,
  type FailureTrace,
} from './api-failure'
import { consentCause } from './delete-consent'
import { partsOf, technicalOf, type DisplayText, type FailureParts } from './display-text'
import type { IconName } from './icons'
import { hasReasonText, reasonText, seesServerDetail } from './reason-text'
import { unexpectedServerError } from './server-error'
import { referrersOf } from './references'
import { isMountOnlyReferrer, isMountReferrer, referrerKey, type RecordRef } from './referrer-label'
import { isVersionUnknown } from './save-conflict'
import { serverReasonKeys } from './server-reasons'
import { pauseOf, pauseText } from './server-pause'

/** An entry a run over several failed on. */
export interface EntryFailure {
  id: string
  reason: DisplayText
  /** Whether running it again can go through. */
  triable: boolean
  /** The change is stored and what failed came after it. */
  written?: boolean
  /** Nobody knows whether the change is stored. */
  unknown?: boolean
  /** The records whose references keep the entry. */
  refs?: readonly RecordRef[]
  /** The entry no longer exists. */
  gone?: boolean
  /** The server was not ready for the change, so that the run did not do it. */
  notRun?: boolean
}

/** A failed entry as its row in the result shows it. */
export interface ResultRow extends EntryFailure {
  name: string
  /** Where the entry opens. */
  to?: string
  /** The icon of what is no document, such as a folder. */
  icon?: IconName
  /** It was refused, but ended the run, and is sent again with what was left. */
  again?: boolean
  /** What `refs` are to the entry; without it they are what it is used on. */
  refsLabel?: string
  /** What failed for parts of the entry, each with its own reason. */
  parts?: readonly ResultPart[]
}

/** An entry a run did not reach, as the result names it. */
export type WaitingRow = Pick<ResultRow, 'id' | 'name' | 'to' | 'icon'>

/** A part of an entry that failed on its own, such as a translation. */
export type ResultPart = Pick<ResultRow, 'id' | 'reason' | 'refs' | 'refsLabel'>

function notRunMarks(item: EachItemResult<unknown>): { notRun?: true; triable?: false } {
  const pause = item.written === true ? null : pauseOf(item)
  if (pause === null) return {}
  return { notRun: true, ...(pause.retryable ? {} : { triable: false }) }
}

/** Whether running a failed entry again can go through: not after a refusal, and not where the change is stored already. */
export const isTriable = (item: EachItemResult<unknown>): boolean =>
  item.written !== true &&
  item.code !== 'NOT_FOUND' &&
  !isVersionUnknown(item) &&
  (item.retryable === true || !isAnsweredRefusal(item))

/** Whether the job itself gives the reason, and not a step of the action on the entry. */
export const isJobReason = (item: EachItemResult<unknown>): boolean => {
  const reason = item.details?.reason
  return (
    item.step === undefined &&
    reason !== undefined &&
    serverReasonKeys('bulkEntry', reason).cause !== 'reason.unrecognised'
  )
}

/**
 * A failure nothing words, with the text of the server for accounts that may manage the system: the cause of an
 * unexpected server error after an answer of `isUnexpectedServerError`, else that an unexpected error occurred.
 */
export function unexpected(t: Translate, item: FailureTrace & { message?: string }): FailureParts {
  if (isUnexpectedServerError(item)) return unwordedAnswer(t, item.message ?? '', unexpectedServerError(t).message)
  const said = unwordedAnswer(t, item.message ?? '', t('list.entryFailed'))
  return { ...said, fix: said.fix ?? t('error.serverLog.fix') }
}

function withoutIds(text: DisplayText): FailureParts {
  const { technical: _, ...parts } = partsOf(text)
  const shown = technicalOf(text).filter((part) => part.errorId === undefined || parts.unworded || seesServerDetail())
  return shown.length ? { ...parts, technical: shown } : parts
}

/** `said` with the error id of the request behind `item` apart, unless the server refused it for a reason the admin words. */
export function withErrorId(t: Translate, item: EachItemResult<unknown>, said: FailureParts): FailureParts {
  const id = isAnsweredRefusal(item) && !said.unworded ? undefined : errorIdPart(t, item)
  return id === undefined || said.technical?.some((part) => part.errorId !== undefined)
    ? said
    : { ...said, technical: [...(said.technical ?? []), id] }
}

/**
 * Why an entry of a run failed and what to do about it, the same for one the browser sent and for one of a job. The
 * server's own text is for accounts that may manage the system, and so is the id of the run, except beside a cause
 * nothing words. `own` is the cause where the caller has words of its own for it.
 */
export const resultReason = (t: Translate, item: EachItemResult<unknown>, own?: FailureParts): FailureParts => {
  const pause = item.written === true ? null : pauseOf(item)
  if (pause) return pauseText(t, pause)
  const said = own ?? causeOf(t, item)
  return seesServerDetail() || said.unworded ? withErrorId(t, item, said) : said
}

function referencedText(t: Translate, refs: readonly RecordRef[]): FailureParts {
  const linking = new Set(refs.filter((ref) => !isMountOnlyReferrer(ref)).map(referrerKey)).size
  if (linking === 0) return { message: t('reason.site.mount'), fix: t('reason.site.mount.fix') }
  const form = linking === 1 ? 'one' : 'other'
  const said = { message: t(`error.referenced_${form}`, { n: linking }), fix: t(`list.referenced.fix_${form}`) }
  if (!refs.some(isMountReferrer)) return said
  return {
    message: `${said.message} ${t('list.referencedMounted')}`,
    fix: `${said.fix} ${t('list.referencedMounted.fix')}`,
  }
}

/** Whether nobody knows if the server carried the request out, since no answer to it came. */
export function isUnanswered(item: EachItemResult<unknown>): boolean {
  return !isVersionUnknown(item) && lacksAnswer(item)
}

function proxyLine(t: Translate, item: EachItemResult<unknown>): Pick<FailureParts, 'technical'> {
  const part = proxyPart(t, item)
  return part ? { technical: [part] } : {}
}

/** Whether a failure is not about the one entry but about every request: no answer came, the session or the right is gone, or the request was held back for the account. */
export const stopsRun = (item: EachItemResult<unknown>): boolean =>
  !item.ok && (isUnanswered(item) || item.status === 401 || item.status === 403 || isHeldBack(item.code))

function causeOf(t: Translate, item: EachItemResult<unknown>): FailureParts {
  if (isJobReason(item)) return reasonText(t, { step: 'bulkEntry', details: item.details }) ?? unexpected(t, item)
  if (item.written === true)
    return {
      message: t('list.entryWritten'),
      fix: t(seesServerDetail() ? 'list.entryWritten.adminFix' : 'list.entryWritten.fix'),
    }
  if (item.code === 'NOT_FOUND') return { message: t('list.entryGone'), fix: t('list.entryGone.fix') }
  const asked = consentCause(t, item.details)
  if (asked) return asked
  const refs = referrersOf(item.details)
  if (refs.length > 0) return referencedText(t, refs)
  if (isUnanswered(item))
    return { message: t('list.entryUnanswered'), fix: t('list.entryUnanswered.fix'), ...proxyLine(t, item) }
  if (isUnexpectedServerError(item)) return unexpected(t, item)
  const said = withoutIds(itemReason(t, item))
  if ((item.retryable !== true || isAnsweredRefusal(item)) && (said.fix !== undefined || said.unworded)) return said
  if (item.status === 403) return { ...said, fix: t('list.forbidden.fix') }
  if (isAnsweredRefusal(item) && item.retryable !== true) return said
  if (item.retryable === true) {
    const cause = isScopeTimeout(item) ? said : hasReasonText(item) ? reasonText(t, item) : null
    return { ...said, message: cause?.message ?? t('list.entryBusy'), fix: cause?.fix ?? t('list.entryBusy.fix') }
  }
  return unexpected(t, item)
}

/** The failure of an entry, with `reason` as the result words it. */
export function entryFailure(item: EachItemResult<unknown>, reason: DisplayText): EntryFailure {
  const refs = referrersOf(item.details)
  return {
    id: item.id,
    reason,
    triable: isTriable(item),
    ...(item.written === true ? { written: true } : {}),
    ...(item.unknown === true ? { unknown: true } : {}),
    ...(refs.length > 0 ? { refs } : {}),
    ...(item.code === 'NOT_FOUND' ? { gone: true } : {}),
    ...notRunMarks(item),
  }
}
