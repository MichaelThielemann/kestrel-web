import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { IconName } from '#kestrel-admin/utils/icons'
import { nextStepText } from '../actions/steps/delivery'
import type { Translate } from '../actions/types'
import type { ApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from './api-failure'
import { deliveryReference } from './delivery-reference'
import { fixOf, messageOf, technicalOf } from './display-text'
import { noticeIcon } from './notice-icon'
import { leftAddress, type EditedDelivery } from './kept-address'
import {
  failureTarget,
  offersRender,
  recordedCause,
  renderFailureView,
  staysFailed,
  visitorsNote,
  type FailedBlockName,
  type FailureOptions,
  type RenderFailureView,
} from './render-failure'

/** The colour a delivery status is shown in. */
export type LiveTone = 'green' | 'red' | 'blue' | 'amber' | 'neutral'

/** The delivery status of a page as the editor's head shows it. */
export interface DeliveryLamp {
  tone: LiveTone
  word: string
  detail: string
  icon?: IconName
  /** Why the last attempt failed. */
  cause?: string
  /** What visitors see meanwhile. */
  note?: string
  /** What repairs it. */
  fix?: string
  when?: string
  reference?: string
  /** The parts of the page a failed render left out. */
  failure?: RenderFailureView
  /** Whether the lamp offers to render again. */
  retry?: boolean
  /** Whether the lamp offers to read the delivery status again. */
  recheck?: true
  /** What is said of a failed read beside a render failure that was read before it. */
  unreadNote?: string
  /** Whether the cause is the page's address, so the lamp leads to its field. */
  address?: true
}

/** What the signed-in person may do about a failed render. */
export interface RenderRights extends FailureOptions {
  publishAll: boolean
}

type KnownFailure = Pick<DeliveryLamp, 'failure' | 'reference'>

/** Whether visitors reach the page, which they also do while a later publish of it failed, but not at a previous address that may show something else. */
export function deliveredOnline(entry: EditedDelivery | null | undefined): boolean {
  if (!entry || (leftAddress(entry) !== null && !entry.keepsPrevious)) return false
  return entry.state === 'live' || (entry.state === 'error' && !!entry.path)
}

/** What is known about a failed render: the parts it failed on, or the error id of any other failure. */
export function knownFailure(
  t: Translate,
  entry: DeliveryEntry,
  rights: RenderRights,
  blockName?: FailedBlockName,
): KnownFailure {
  const failure = renderFailureView(t, entry, rights, blockName)
  if (failure !== undefined) return { failure }
  const reference = deliveryReference(entry.staleError ?? entry.error)
  return reference === undefined ? {} : { reference }
}

const RENDER_AGAIN = new Set(['render-failed', 'render-threw', 'render-unavailable', 'storage-busy'])

const failedReason = (entry: DeliveryEntry) => (entry.staleError === null ? entry.reason : entry.staleReason)

function causeLines(
  t: Translate,
  entry: DeliveryEntry,
  rendersByHand: boolean,
  rights: RenderRights,
): Pick<DeliveryLamp, 'cause' | 'fix' | 'address'> {
  const worded = recordedCause(t, entry)
  if (worded === null) return {}
  const reason = failedReason(entry)
  const offered = rendersByHand || !RENDER_AGAIN.has(reason ?? '')
  const address = reason === 'storage-name-too-long' && failureTarget(entry) === 'address'
  const fix = address && rights.step === 'none' ? t('editorStatus.delivery.askAdmin') : worded.fix
  return { cause: worded.message, ...(offered && fix !== undefined ? { fix } : {}), ...(address ? { address } : {}) }
}

function noteOf(t: Translate, entry: EditedDelivery): Pick<DeliveryLamp, 'note'> {
  const note = visitorsNote(t, entry)
  return note === undefined ? {} : { note }
}

const refusedRead = (failure: ApiError): boolean => failure.status === 403

function failedRead(t: Translate, failure: ApiError) {
  const said = apiErrorDisplay(t, failure, '')
  return { said, reference: technicalOf(said).find((part) => part.errorId !== undefined)?.errorId }
}

/** The lamp of a page whose delivery status could not be read, with why and what to do. */
export function unreadLamp(t: Translate, failure: ApiError): DeliveryLamp {
  const { said, reference } = failedRead(t, failure)
  const refused = refusedRead(failure)
  return {
    tone: 'amber',
    word: t('editorStatus.word.unread'),
    icon: noticeIcon.warning,
    detail: t('editorStatus.delivery.unread'),
    cause: messageOf(said),
    fix: refused ? t('list.forbidden.fix') : (fixOf(said) ?? t('editorStatus.delivery.unread.fix')),
    ...(reference === undefined ? {} : { reference }),
    ...(refused ? {} : { recheck: true }),
  }
}

/** A render failure that was read before, kept as it is while the latest read failed. */
export function besideFailedRead(t: Translate, lamp: DeliveryLamp, failure: ApiError): DeliveryLamp {
  const { said, reference } = failedRead(t, failure)
  const refused = refusedRead(failure)
  const unreadNote = [
    t('editorStatus.delivery.unread'),
    messageOf(said),
    reference === undefined ? '' : `${t('editorStatus.live.referenceLabel')} ${reference}`,
    refused ? t('list.forbidden.fix') : '',
  ]
    .filter(Boolean)
    .join(' ')
  return { ...lamp, unreadNote, ...(refused ? {} : { recheck: true }) }
}

/** The lamp of a page whose failed render is tried again by itself, which it says only where that can help. */
export function retryingLamp(
  t: Translate,
  entry: EditedDelivery,
  known: KnownFailure,
  rights: RenderRights,
): DeliveryLamp {
  const detail = t(staysFailed(entry) ? 'editorStatus.live.error' : 'editorStatus.delivery.retrying')
  return {
    tone: 'red',
    word: t('editorStatus.word.error'),
    detail,
    ...noteOf(t, entry),
    ...causeLines(t, entry, false, rights),
    ...known,
  }
}

/** The lamp of a page whose failed render is not tried again. */
export function givenUpLamp(
  t: Translate,
  entry: EditedDelivery,
  known: KnownFailure,
  rights: RenderRights,
): DeliveryLamp {
  const retry = offersRender(entry, rights.retry)
  const named =
    known.failure !== undefined &&
    (known.failure.fix !== undefined || known.failure.rows.some((row) => row.fix !== undefined))
  return {
    tone: 'red',
    word: t(entry.staleFailed ? 'editorStatus.word.staleFailed' : 'editorStatus.word.error'),
    detail: t(entry.staleFailed ? 'editorStatus.delivery.staleFailed' : 'editorStatus.live.error'),
    ...noteOf(t, entry),
    ...(retry || named ? {} : { fix: nextStepText(t, rights.publishAll) }),
    retry,
    ...causeLines(t, entry, rights.retry || rights.publishAll, rights),
    ...known,
  }
}

/** The lamp of a page that is still online because taking it down failed. */
export function withdrawalLamp(t: Translate, entry: DeliveryEntry, rights: RenderRights): DeliveryLamp {
  const reference = deliveryReference(entry.staleError ?? entry.error)
  const retried = entry.stale && !entry.staleFailed
  return {
    tone: 'red',
    word: t('editorStatus.word.error'),
    detail: t(retried ? 'editorStatus.delivery.withdrawRetrying' : 'editorStatus.delivery.withdrawFailed'),
    ...(retried ? {} : { fix: nextStepText(t, rights.publishAll) }),
    ...causeLines(t, entry, !retried && rights.publishAll, rights),
    ...(reference === undefined ? {} : { reference }),
  }
}
