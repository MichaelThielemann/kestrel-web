import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { lengthKindOf, tooLongText } from './length-limits'
import { LONG_NAME_REASONS, serverReasonKeys, type ReasonArea, type ServerReasonKeys } from './server-reasons'

/** What a failed answer states about its cause. */
export interface ReasonSource {
  step?: string
  details?: Pick<ApiErrorDetails, 'reason' | 'field' | 'path' | 'roles' | 'limit' | 'total' | 'unhidden'>
  /** What of a failed render carries the name, for a reason about one that is too long. */
  target?: keyof typeof LONG_NAME_REASONS
}

/** The cause of a failure as a sentence, and what to do about it where something is likely to help. */
export interface ReasonText {
  message: string
  fix?: string
}

const AREAS: readonly ReasonArea[] = [
  'authn',
  'delivery',
  'media',
  'transfer',
  'authz',
  'content',
  'revisions',
  'site',
  'workflow',
  'bulk',
  'bulkEntry',
  'bulkStop',
  'replication',
  'storage',
  'server',
  'markup',
  'svg',
  'kept',
]
const DATABASE_STEPS = /^(?:content|revisions|persistence|authn|settings|audit|site|workflow)\./
const DATABASE_CHECKED = new Set(['storage-io-failed', 'storage-damaged'])

/** Whether some part of the admin has words for `reason`. */
export const isWordedReason = (reason: string): boolean =>
  AREAS.some((area) => serverReasonKeys(area, reason).cause !== 'reason.unrecognised')

let manages = false

/** Records whether the account of the page may manage the system, which decides how much a failure says. */
export function holdSystemManager(value: boolean): void {
  if (import.meta.client) manages = value
}

/** A failure the server records: the cause in the admin's words, and the server's own text, which is English, to show apart from it. */
export interface WordedFailure {
  cause: string | null
  fix?: string
  server: string | null
}

/** The cause and fix of `reason`; without a worded one, the sentence that points to the text of the server, or `null` without that text. */
export function wordedFailure(
  t: Translate,
  server: string | null,
  reason: string | null | undefined,
  step = '',
  target?: ReasonSource['target'],
): WordedFailure {
  const worded = reason ? reasonText(t, { step, details: { reason }, target }) : null
  if (worded === null) return { cause: server === null ? null : t('reason.seeServerMessage'), server }
  return { cause: worded.message, ...(worded.fix === undefined ? {} : { fix: worded.fix }), server }
}

/** Whether the account of the page reads the text the server gives a failure, which may name settings and keys. */
export const seesServerDetail = (): boolean => manages

/** Whether `reason` is why the server does not read a text in HTML to its end. */
export const isMarkupReason = (reason: string): boolean =>
  serverReasonKeys('markup', reason).cause !== 'reason.unrecognised'

/** Whether `reason` is that a write concerns a field the account may not change. */
export const isKeptReason = (reason: string | undefined): boolean => reason?.startsWith('kept-') === true

const isArea = (value: string): value is ReasonArea => (AREAS as readonly string[]).includes(value)

function areaOf(reason: string, step: string): ReasonArea | null {
  if (reason.startsWith('storage-')) return 'storage'
  if (reason === 'body-budget') return 'server'
  if (isKeptReason(reason)) return 'kept'
  if (step.startsWith('sanitize.svg')) return 'svg'
  if (isMarkupReason(reason)) return 'markup'
  if (serverReasonKeys('references', reason).cause !== 'reason.unrecognised') return 'references'
  const module = step.split(/[.:-]/)[0] ?? ''
  if (module === 'mfa' && serverReasonKeys('authn', reason).cause !== 'reason.unrecognised') return 'authn'
  return isArea(module) ? module : null
}

function causeOf(t: Translate, keys: ServerReasonKeys, details: NonNullable<ReasonSource['details']>): string {
  const value = keys.named ? details[keys.named.param] : undefined
  if (keys.named && value) return t(keys.named.cause, { [keys.named.param]: value })
  return t(keys.cause, { reason: details.reason })
}

function fixOf(t: Translate, keys: ServerReasonKeys, reason: string, step: string): string | undefined {
  if (!manages) return keys.fix ? t(keys.fix) : keys.adminFix && t('reason.askAdministrator')
  const own = keys.adminFix ?? keys.fix
  if (own === undefined) return undefined
  return DATABASE_CHECKED.has(reason) && DATABASE_STEPS.test(step) ? `${t(own)} ${t('reason.databaseCheck')}` : t(own)
}

const referred = (t: Translate, message: string): ReasonText =>
  manages ? { message: `${message} ${t('reason.details.admin')}` } : { message, fix: t('reason.details.editor') }

/** What is said where no cause is known: where the details are, or for an account that may not manage the system, whom to ask. */
export const unknownCause = (t: Translate): ReasonText => referred(t, t('reason.unknownCause'))

/** `wordedFailure` for a list somebody who may not manage the system reads too: they get no text of the server, and are told whom to ask. */
export function readerFailure(
  t: Translate,
  server: string | null,
  reason: string | null | undefined,
  step = '',
): WordedFailure {
  if (manages) return wordedFailure(t, server, reason, step)
  const worded = reason ? reasonText(t, { step, details: { reason } }) : null
  return {
    cause: worded?.message ?? t('reason.unknownCause'),
    fix: worded?.fix ?? t('reason.details.editor'),
    server: null,
  }
}

function lengthReason(t: Translate, { reason, field, limit }: NonNullable<ReasonSource['details']>): ReasonText | null {
  return reason === 'too-long' && typeof limit === 'number' ? tooLongText(t, lengthKindOf(field ?? ''), limit) : null
}

function undeclaredReason(
  t: Translate,
  { reason, total, unhidden }: NonNullable<ReasonSource['details']>,
): ReasonText | null {
  if (reason !== 'undeclared' || typeof total !== 'number') return null
  const counted = t(`reason.content.undeclared.counted_${total === 1 ? 'one' : 'other'}`, { n: total })
  if (!unhidden) return { message: counted, fix: t('reason.content.undeclared.fix') }
  const shown = t(`reason.content.undeclared.unhidden_${unhidden === 1 ? 'one' : 'other'}`, { n: unhidden })
  return { message: `${counted} ${shown}`, fix: t('reason.content.undeclared.fix') }
}

function rolesReason(t: Translate, { reason, roles }: NonNullable<ReasonSource['details']>): ReasonText | null {
  if (reason !== 'role-beyond-rights' || !roles?.length) return null
  const message = t(`reason.authn.role-beyond-rights.counted_${roles.length === 1 ? 'one' : 'other'}`, {
    roles: roles.join(', '),
  })
  return { message, fix: t('reason.authn.role-beyond-rights.fix') }
}

/** Whether the catalog has a sentence of its own for the `details.reason` of a failed answer. */
export function hasReasonText(source: ReasonSource): boolean {
  const reason = source.details?.reason
  if (reason === undefined || reason === '') return false
  if (reason === 'too-long' && typeof source.details?.limit === 'number') return true
  const area = areaOf(reason, source.step ?? '')
  return area !== null && serverReasonKeys(area, reason).cause !== 'reason.unrecognised'
}

/**
 * The wording of the `details.reason` of a failed answer; `null` without a reason, or for one that belongs to no module
 * this admin words. Somebody who may not manage the system reads no log and no reason name, and is referred to an
 * administrator instead.
 */
export function reasonText(t: Translate, source: ReasonSource): ReasonText | null {
  const details = source.details
  const reason = details?.reason
  if (details === undefined || reason === undefined || reason === '') return null
  const long = lengthReason(t, details)
  if (long !== null) return long
  const lost = undeclaredReason(t, details)
  if (lost !== null) return lost
  const beyond = rolesReason(t, details)
  if (beyond !== null) return beyond
  const step = source.step ?? ''
  const area = areaOf(reason, step)
  if (area === null) return null
  const keys =
    reason === 'storage-name-too-long' && source.target
      ? LONG_NAME_REASONS[source.target]
      : serverReasonKeys(area, reason)
  if (keys.cause === 'reason.unrecognised') return manages ? referred(t, causeOf(t, keys, details)) : unknownCause(t)
  const message = causeOf(t, keys, details)
  if (reason === 'unknown' || reason === 'storage-unknown') return referred(t, message)
  const fix = fixOf(t, keys, reason, step)
  return fix === undefined ? { message } : { message, fix }
}
