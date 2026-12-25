import type { ApiErrorDetails, BulkJob, BulkJobFailure } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { EachItemResult, Translate } from '../actions/types'
import { outcomeText, partlyDone, type BulkVerb } from './bulk-outcome'
import type { FailureParts } from './display-text'
import type { NoticeTone } from './notice-icon'
import { reasonText, seesServerDetail } from './reason-text'
import { serverReasonKeys } from './server-reasons'
import type { AdminWord } from './workflow-status'
import { transitionLabel } from './workflow-transitions'

/** How many entries an action handles from the browser, one request each, before it becomes a job of the server. */
export const BULK_THRESHOLD = 20

function thresholdOf(setting: unknown): number {
  const value = typeof setting === 'string' && setting.trim() !== '' ? Number(setting) : setting
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : BULK_THRESHOLD
}

/**
 * Whether `action` on `count` entries runs as a job: above the limit of `runtimeConfig.public.kestrelBulkThreshold`
 * (`setting`; `BULK_THRESHOLD` for anything but a whole number above 0), where the collection has a start route for it.
 */
export function runsAsJob(collection: Pick<AdminCollection, 'bulk'>, action: string, count: number, setting: unknown): boolean {
  return collection.bulk?.[action] !== undefined && count > thresholdOf(setting)
}

/** Whether the server still works on the job; a state this admin does not know counts as ended once the job has a date of removal. */
export function isUnderWay(job: BulkJob): boolean {
  if (['running', 'cancelling'].includes(job.state)) return true
  return !['finished', 'cancelled', 'stopped'].includes(job.state) && job.expiresAt === undefined
}

/** Whether an ended job has failed entries or entries it did not reach, which the person has to see. */
export const hasOutcomeToShow = (job: BulkJob): boolean => !isUnderWay(job) && (job.failed > 0 || job.open > 0)

/** What the job does to its entries, in the words of the list; an action this admin does not know has a general name. */
export function verbOf(job: Pick<BulkJob, 'action'>, collection: AdminCollection | undefined, t: AdminWord, lang: string): BulkVerb {
  const { action } = job
  if (collection !== undefined) {
    if (collection.transitions?.some((transition) => transition.name === action)) return { kind: 'step', label: transitionLabel(collection, action, t, lang) }
    if (action === 'publish' || action === 'unpublish') return { kind: action }
    if (action === 'delete') return { kind: collection.capabilities.trash === undefined ? 'delete' : 'trash' }
  }
  return { kind: 'step', label: t('bulkJob.action') }
}

/** The name of an action, as its button has it. */
export function actionLabel(t: Translate, verb: BulkVerb): string {
  if (verb.kind === 'step') return verb.label
  if (verb.kind === 'publish') return t('list.bulkPublish')
  return t(verb.kind === 'unpublish' ? 'list.bulkUnpublish' : 'list.bulkDelete')
}

type Said = NonNullable<BulkJob['stop']>

function causeText(t: Translate, area: 'bulk' | 'bulkStop', said: Said): FailureParts {
  if (serverReasonKeys(area, said.code).cause !== 'reason.unrecognised') return reasonText(t, { step: area, details: { reason: said.code } }) ?? { message: '' }
  const message = t('reason.unknownCause')
  if (seesServerDetail()) return { message, technical: [{ text: `${said.message}; ${said.fix}`, server: true }] }
  return { message, fix: t('reason.details.editor') }
}

function withLead(lead: string, cause: FailureParts): FailureParts {
  return { ...cause, message: `${lead} ${cause.message}` }
}

/** The line a job shows on every page of the admin: how far it is, or how it ended and what to do. */
export function bulkJobText(t: Translate, job: BulkJob, verb: BulkVerb): { tone: NoticeTone, text: FailureParts } {
  const action = actionLabel(t, verb)
  const counts = { action, settled: job.done + job.failed, total: job.total, outcome: partlyDone(t, job) }
  if (job.rests !== undefined) return { tone: 'warning', text: withLead(t('bulkJob.rests', counts), causeText(t, 'bulk', job.rests)) }
  if (job.state === 'cancelling') return { tone: 'info', text: { message: t('bulkJob.cancelling', counts) } }
  if (isUnderWay(job)) return { tone: 'info', text: { message: t('bulkJob.running', counts) } }
  if (job.state === 'cancelled') return { tone: 'warning', text: { message: t('bulkJob.cancelled', counts) } }
  if (job.state === 'stopped') return { tone: 'warning', text: job.stop === undefined ? { message: t('bulkJob.stopped', counts) } : withLead(t('bulkJob.stopped', counts), causeText(t, 'bulkStop', job.stop)) }
  if (job.state === 'finished') return { tone: job.failed > 0 ? 'warning' : 'success', text: { message: `${outcomeText(t, verb, job)}.` } }
  return { tone: 'info', text: { message: t('bulkJob.ended', counts) } }
}

const STATUS: ReadonlyMap<string, number> = new Map(Object.entries({
  VALIDATION: 400, DANGLING_REF: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413, UNSUPPORTED: 415, RATE_LIMITED: 429, INTERNAL: 500, TRANSIENT: 503,
}))

function statusOf({ code, retryable, runId }: BulkJobFailure): number {
  return STATUS.get(code) ?? (retryable ? 503 : runId === undefined ? 409 : 500)
}

/** A failed entry of a job in the shape of one the browser sent itself, so that both read the same. */
export function failedItem(failure: BulkJobFailure): EachItemResult<never> {
  const { id, code, message, retryable, runId, step, written, details } = failure
  return {
    id, ok: false, status: statusOf(failure), code, message, retryable, reached: true,
    ...(runId === undefined ? {} : { runId }), ...(step === undefined ? {} : { step }), ...(written === true ? { written } : {}),
    ...(details === undefined ? {} : { details: boundaryCast<ApiErrorDetails>(details, 'json') }),
  }
}
