import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { serverReasonKeys, type ReasonArea, type ServerReasonKeys } from './server-reasons'

/** What a failed answer states about its cause. */
export interface ReasonSource {
  step?: string
  details?: Pick<ApiErrorDetails, 'reason' | 'field' | 'path'>
}

/** The cause of a failure as a sentence, and what to do about it where something is likely to help. */
export interface ReasonText {
  message: string
  fix?: string
}

const AREAS: readonly ReasonArea[] = ['authn', 'authz', 'content', 'revisions', 'site', 'workflow', 'replication', 'storage']
const DATABASE_STEPS = /^(?:content|revisions|persistence|authn|settings|audit|site|workflow)\./
const DATABASE_CHECKED = new Set(['storage-io-failed', 'storage-damaged'])

let manages = false

/** Records whether the account of the page may manage the system, which decides how much a failure says. */
export function holdSystemManager(value: boolean): void {
  if (import.meta.client) manages = value
}

/** A failure the server records with its text and, where it names one, the reason: the admin's wording of that reason beside the text. */
export interface WordedFailure { error: string | null, cause?: string, fix?: string }

/** `error` with the cause and fix of `reason`; the text of the server alone without a worded reason. */
export function wordedFailure(t: Translate, error: string | null, reason: string | null | undefined, step = ''): WordedFailure {
  const worded = reason ? reasonText(t, { step, details: { reason } }) : null
  if (worded === null) return { error }
  return { error, cause: worded.message, ...(worded.fix === undefined ? {} : { fix: worded.fix }) }
}

/** Whether the account of the page reads the text the server gives a failure, which may name settings and keys. */
export const seesServerDetail = (): boolean => manages

const isArea = (value: string): value is ReasonArea => (AREAS as readonly string[]).includes(value)

const knows = (area: ReasonArea, reason: string): boolean => serverReasonKeys(area, reason).cause === `reason.${area}.${reason}`

function areaOf(reason: string, step: string): ReasonArea | null {
  if (reason.startsWith('storage-')) return 'storage'
  const module = step.split(/[.:-]/)[0] ?? ''
  if (isArea(module)) return module
  return AREAS.find((area) => knows(area, reason)) ?? null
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

/**
 * The wording of the `details.reason` of a failed answer; `null` without a reason, or for one that belongs to no module
 * this admin words. Somebody who may not manage the system reads no log and no reason name, and is referred to an
 * administrator instead.
 */
export function reasonText(t: Translate, source: ReasonSource): ReasonText | null {
  const details = source.details
  const reason = details?.reason
  if (details === undefined || reason === undefined || reason === '') return null
  const step = source.step ?? ''
  const area = areaOf(reason, step)
  if (area === null) return null
  const keys = serverReasonKeys(area, reason)
  const pointer = () => t(manages ? 'reason.details.admin' : 'reason.details.editor')
  if (keys.cause === 'reason.unrecognised') {
    return { message: `${manages ? causeOf(t, keys, details) : t('reason.unknownCause')} ${pointer()}` }
  }
  const message = causeOf(t, keys, details)
  if (reason === 'unknown' || reason === 'storage-unknown') return { message: `${message} ${pointer()}` }
  const fix = fixOf(t, keys, reason, step)
  return fix === undefined ? { message } : { message, fix }
}
