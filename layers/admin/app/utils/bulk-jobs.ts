import type { ApiErrorDetails, BulkJob, BulkJobDetail, BulkJobFailure } from '#kestrel-admin/types/api'
import type { AdminCollection, Capability } from '#kestrel-admin/types/kestrel'
import { transitionBulkAction } from '#kestrel-core/app/utils/bulk-action'
import { boundaryCast } from '#kestrel/cast'
import type { EachItemResult, Translate } from '../actions/types'
import { filesVerb, worksOnFiles } from './bulk-files'
import {
  actionLabel,
  doneText,
  notRunTitle,
  outcomeText,
  outcomeTitle,
  partlyDone,
  type BulkVerb,
} from './bulk-outcome'
import type { JobTrouble } from './bulk-job-poll'
import {
  answeredMessage,
  errorIdPart,
  isAnsweredRefusal,
  isScopeTimeout,
  isUnexpectedServerError,
  withDetail,
  type Answer,
  type FailureTrace,
} from './api-failure'
import { fixOf, isUnworded, withFix, withMessage, type DisplayText, type FailureParts } from './display-text'
import type { NoticeTone } from './notice-icon'
import { reasonText, seesServerDetail } from './reason-text'
import { collectionTypeLabel } from './referrer-label'
import { emptyIsDraft, needsLook, NOTES, noteText, restoreNotes, type RestoreNotes } from './restore-notes'
import { serverReasonKeys } from './server-reasons'
import type { AdminWord } from './workflow-status'
import { transitionLabel } from './workflow-transitions'

/** How many entries an action handles from the browser, one request each, before it becomes a job of the server. */
export const BULK_THRESHOLD = 20

/**
 * Whether `count` entries are more than an action handles from the browser without further ado: the limit of
 * `runtimeConfig.public.kestrelBulkThreshold` (`setting`; `BULK_THRESHOLD` for anything but a whole number above 0).
 */
export function isMany(count: number, setting: unknown): boolean {
  const value = typeof setting === 'string' && setting.trim() !== '' ? Number(setting) : setting
  return count > (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : BULK_THRESHOLD)
}

/** Whether an action on `count` entries runs as a job: for more than `isMany` allows, where the schema names a `route` that starts it. */
export function runsAsJob(route: Capability | undefined, count: number, setting: unknown): boolean {
  return route !== undefined && isMany(count, setting)
}

/** Whether an action on chosen entries of a list can run as a job. `restore` starts from the trash and does not count. */
export function startsFromList({ bulk, transitions = [] }: Pick<AdminCollection, 'bulk' | 'transitions'>): boolean {
  return [bulk?.publish, bulk?.unpublish, bulk?.delete, ...transitions.map((transition) => transition.bulk)].some(
    (route) => route !== undefined,
  )
}

/** Whether the server still works on the job; a state this admin does not know counts as ended once the job has a date of removal. */
export function isUnderWay(job: BulkJob): boolean {
  if (['running', 'cancelling'].includes(job.state)) return true
  return !['finished', 'cancelled', 'stopped'].includes(job.state) && job.expiresAt === undefined
}

/** A job as the page holds it. `notes` is there for an ended restore that brought entries back, and `null` where it could not be read. */
export type HeldJob = BulkJob & { notes?: RestoreNotes | null }

/** Whether the job is an ended restore that brought entries back. Only the job itself, and not the list of jobs, says how many of them need a look. */
export const hasRestored = (job: BulkJob): boolean =>
  job.action === 'restore' && !worksOnFiles(job) && !isUnderWay(job) && job.done > 0

/** The job in the answer to reading it alone. */
export const heldJob = (detail: BulkJobDetail): HeldJob =>
  hasRestored(detail) ? { ...detail, notes: restoreNotes(detail) } : detail

/** Whether an ended job has failed entries, entries it did not reach or restored ones that need a look, which the person has to see. */
export const hasOutcomeToShow = (job: HeldJob): boolean =>
  !isUnderWay(job) && (job.failed > 0 || job.open > 0 || (job.notes ? needsLook(job.notes) : false))

/** The content language the job was started in, where its action takes one: a status in the body, a workflow step in the query. */
export function jobLocale({ body, query }: Pick<BulkJob, 'body' | 'query'>): string | undefined {
  return [body.locale, query.locale].find((locale) => typeof locale === 'string')
}

/** What the job does to its entries, in the words of the list; an action this admin does not know has a general name. */
export function verbOf(
  job: Pick<BulkJob, 'action' | 'collection' | 'body'>,
  collection: AdminCollection | undefined,
  t: AdminWord,
  lang: string,
): BulkVerb {
  const { action } = job
  const onFiles = worksOnFiles(job) ? filesVerb(job) : undefined
  if (onFiles !== undefined) return onFiles
  if (collection !== undefined) {
    const transition = collection.transitions?.find(({ name }) => transitionBulkAction(name) === action)
    if (transition !== undefined) return { kind: 'step', label: transitionLabel(collection, transition.name, t, lang) }
    if (action === 'publish' || action === 'unpublish') return { kind: action }
    const name = collectionTypeLabel(collection, collection.name, lang)
    if (action === 'restore')
      return { kind: 'restore', to: name, ...(emptyIsDraft(collection) ? { emptyAsDraft: true } : {}) }
    if (action === 'delete')
      return collection.capabilities.trash === undefined ? { kind: 'delete' } : { kind: 'trash', from: name }
  }
  return { kind: 'step', label: t('bulkJob.action') }
}

type Said = NonNullable<BulkJob['stop']>

function causeText(t: Translate, area: 'bulk' | 'bulkStop', said: Said): FailureParts {
  if (serverReasonKeys(area, said.code).cause !== 'reason.unrecognised')
    return reasonText(t, { step: area, details: { reason: said.code } }) ?? { message: '' }
  const message = t('reason.unknownCause')
  if (seesServerDetail()) return { message, technical: [{ text: `${said.message}; ${said.fix}`, server: true }] }
  return { message, fix: t('reason.details.editor') }
}

function phaseOf(job: BulkJob): 'rests' | 'cancelling' | 'running' | 'cancelled' | 'stopped' | 'ended' {
  if (job.rests !== undefined) return 'rests'
  if (job.state === 'cancelling' || job.state === 'cancelled' || job.state === 'stopped') return job.state
  return isUnderWay(job) ? 'running' : 'ended'
}

/** The heading over the result of a job. */
export function jobTitle(t: Translate, job: BulkJob, verb: BulkVerb, notRun = 0): string {
  if (job.state !== 'finished' || job.failed === 0)
    return t(`bulkJob.title.${phaseOf(job)}`, { action: actionLabel(t, verb) })
  const failed = job.failed - notRun
  return failed > 0 ? outcomeTitle(t, verb, { failed, total: job.total }) : notRunTitle(t, verb, notRun)
}

/** What there is to say about a job that did not finish, below its `jobTitle`: how far it is or got, then `noted`, why it ended, and what to do. */
export function jobStateText(
  t: Translate,
  job: BulkJob,
  notRun = 0,
  noted: readonly string[] = [],
): { tone: NoticeTone; text: FailureParts } {
  const phase = phaseOf(job)
  if (phase === 'rests' && job.rests !== undefined) return { tone: 'warning', text: causeText(t, 'bulk', job.rests) }
  if (phase === 'running' || phase === 'cancelling')
    return {
      tone: 'info',
      text: { message: t(`bulkJob.${phase}`, { settled: job.done + job.failed, total: job.total }) },
    }
  const counts = [
    `${partlyDone(t, { done: job.done, failed: job.failed - notRun, open: job.open + notRun })}.`,
    ...noted,
  ].join(' ')
  if (phase !== 'stopped' || job.stop === undefined)
    return { tone: phase === 'ended' ? 'info' : 'warning', text: { message: counts } }
  const cause = causeText(t, 'bulkStop', job.stop)
  return { tone: 'warning', text: { ...cause, message: `${counts} ${cause.message}` } }
}

function finishedText(t: Translate, job: BulkJob, verb: BulkVerb, notRun: number): string {
  if (notRun === 0) return outcomeText(t, verb, job)
  const failed = job.failed - notRun
  if (job.done === 0 && failed === 0) return notRunTitle(t, verb, notRun)
  const ran =
    job.done === 0
      ? outcomeTitle(t, verb, { failed, total: job.total })
      : outcomeText(t, verb, { done: job.done, failed })
  return `${ran}, ${t('list.notRunCount', { n: notRun })}`
}

/** The line a job shows on every page of the admin: how far it is, or how it ended and what to do. */
export function bulkJobText(
  t: Translate,
  job: HeldJob,
  verb: BulkVerb,
  notRun = 0,
): { tone: NoticeTone; text: FailureParts } {
  const asDrafts = verb.kind === 'restore' && verb.emptyAsDraft === true
  const noted = NOTES.flatMap((note) => (job.notes?.[note] ? [noteText(t, note, job.notes[note], asDrafts)] : []))
  if (job.state === 'finished') {
    const whole = job.failed === 0
    return {
      tone: whole && noted.length === 0 ? 'success' : 'warning',
      text: {
        message: [`${whole ? doneText(t, verb, job.done) : finishedText(t, job, verb, notRun)}.`, ...noted].join(' '),
      },
    }
  }
  const phase = phaseOf(job)
  const { tone, text } = jobStateText(t, job, notRun, noted)
  const title = () => jobTitle(t, job, verb, notRun)
  const lead =
    phase === 'rests' ? `${title()}.` : `${phase === 'running' || phase === 'ended' ? actionLabel(t, verb) : title()}:`
  return { tone, text: { ...text, message: `${lead} ${text.message}` } }
}

/** What is said while the state of `count` jobs under way cannot be read. */
export const troubleText = (t: Translate, trouble: JobTrouble, count: number): FailureParts => ({
  message: t(`bulkJob.${trouble}_${count === 1 ? 'one' : 'other'}`),
  fix: t(trouble === 'failing' && seesServerDetail() ? 'bulkJob.failing.adminFix' : `bulkJob.${trouble}.fix`),
})

/** The line for several jobs at once. */
export function severalText(t: Translate, jobs: readonly HeldJob[]): { tone: NoticeTone; text: FailureParts } {
  const running = jobs.filter(isUnderWay).length
  const tone = jobs.some((job) => hasOutcomeToShow(job) || job.failed > 0 || job.rests !== undefined)
    ? 'warning'
    : 'info'
  if (running === 0)
    return {
      tone,
      text: { message: t(tone === 'info' ? 'bulkJob.severalDone' : 'bulkJob.severalEnded', { n: jobs.length }) },
    }
  return {
    tone,
    text: { message: t(running === 1 ? 'bulkJob.several_one' : 'bulkJob.several_other', { running, n: jobs.length }) },
  }
}

/** How far jobs are, in percent and in words. */
export function jobProgress(t: Translate, jobs: readonly BulkJob[]): { value: number; valueText: string } {
  const settled = jobs.reduce((sum, job) => sum + job.done + job.failed, 0)
  const total = jobs.reduce((sum, job) => sum + job.total, 0)
  return { value: total === 0 ? 100 : (settled / total) * 100, valueText: t('bulkJob.progress', { settled, total }) }
}

/** The button that runs an ended job again: what failed and can go through, and what the job did not reach; undefined where there is neither. */
export function retryLabel(t: Translate, job: BulkJob): string | undefined {
  if (isUnderWay(job) || job.open + job.retryable === 0) return undefined
  if (job.open === 0) return t('list.publishRetryCount', { n: job.retryable })
  return t(job.state === 'stopped' ? 'bulkJob.continue' : 'bulkJob.runRest')
}

/**
 * `lead` with why a request about a job failed and what to do about it, for `failureDisplay` or `toastFailure` of the
 * same error. `unreachedFix` is what to do where no answer came.
 */
export function jobRequestFailure(t: Translate, err: Answer & { retryable?: boolean }, lead: string): DisplayText {
  const said = answeredMessage(t, err, lead)
  if (fixOf(said) !== undefined || isUnworded(said)) return said
  if (err.reached === false || isUnexpectedServerError(err)) return said
  if (isScopeTimeout(err) || reasonText(t, err)?.fix !== undefined) return said
  if (isAnsweredRefusal(err)) return err.status === 403 ? withFix(said, t('list.forbidden.fix')) : said
  const cause = t(err.retryable === true ? 'list.entryBusy' : 'bulkJob.serverError')
  return withFix(
    withMessage(said, (message) => withDetail(t, message, cause)),
    t(seesServerDetail() ? 'bulkJob.serverError.adminFix' : 'bulkJob.serverError.fix'),
  )
}

/** Says that no answer came to removing a job, so that it may be gone or not; names the error id itself, for `toastFailureText`. */
export function removalUnknown(t: Translate, err: FailureTrace): DisplayText {
  const id = errorIdPart(t, err)
  return {
    message: t('bulkJob.removeUnknown'),
    fix: t('error.unreached.fix'),
    ...(id === undefined ? {} : { technical: [id] }),
  }
}

const STATUS: ReadonlyMap<string, number> = new Map(
  Object.entries({
    VALIDATION: 400,
    DANGLING_REF: 400,
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    PAYLOAD_TOO_LARGE: 413,
    UNSUPPORTED: 415,
    RATE_LIMITED: 429,
    INTERNAL: 500,
    TRANSIENT: 503,
  }),
)

function statusOf({ code, retryable, runId }: BulkJobFailure): number {
  return STATUS.get(code) ?? (retryable ? 503 : runId === undefined ? 409 : 500)
}

/** A failed entry of a job in the shape of one the browser sent itself, so that both read the same. */
export function failedItem(failure: BulkJobFailure): EachItemResult<never> {
  const { id, code, message, retryable, runId, step, written, writtenUnknown, details } = failure
  return {
    id,
    ok: false,
    status: statusOf(failure),
    code,
    message,
    retryable,
    reached: true,
    ...(runId === undefined ? {} : { runId }),
    ...(step === undefined ? {} : { step }),
    ...(written === true ? { written } : {}),
    ...(writtenUnknown === true ? { unknown: true } : {}),
    ...(details === undefined ? {} : { details: boundaryCast<ApiErrorDetails>(details, 'json') }),
  }
}
