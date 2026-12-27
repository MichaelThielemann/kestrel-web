import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'
import { compactText, partsOf, withMessage, type DisplayText, type FailureParts } from './display-text'
import { seesServerDetail, type ReasonText } from './reason-text'

interface PauseWords {
  cause: CatalogKey
  fix: CatalogKey
  adminFix?: CatalogKey
  measured?: CatalogKey
  failed?: Pick<PauseWords, 'cause' | 'fix' | 'adminFix'>
  names?: 'migrations'
  lasting?: true
  short?: { cause: CatalogKey; measured?: CatalogKey; failed?: CatalogKey }
}

const PAUSES: Readonly<Record<string, PauseWords>> = {
  'reference-index-building': {
    cause: 'pause.indexBuilding',
    measured: 'pause.indexBuilding.percent',
    fix: 'pause.wait.fix',
    failed: { cause: 'pause.indexFailed', fix: 'pause.indexFailed.fix', adminFix: 'pause.indexFailed.adminFix' },
    short: {
      cause: 'pause.indexBuilding.short',
      measured: 'pause.indexBuilding.short.percent',
      failed: 'pause.indexFailed.short',
    },
  },
  'site-paths-building': {
    cause: 'reason.site.site-paths-building',
    measured: 'pause.pathsBuilding.percent',
    fix: 'pause.wait.fix',
    failed: { cause: 'pause.pathsFailed', fix: 'pause.indexFailed.fix', adminFix: 'pause.indexFailed.adminFix' },
  },
  'rebuild-outdated': { cause: 'reason.site.rebuild-outdated', fix: 'reason.site.rebuild-outdated.fix' },
  'paths-building': { cause: 'reason.delivery.paths-building', fix: 'reason.delivery.paths-building.fix' },
  'paths-failed': {
    cause: 'reason.delivery.paths-failed',
    fix: 'pause.informAdmin.fix',
    adminFix: 'reason.delivery.paths-failed.adminFix',
    lasting: true,
  },
  'paths-stopping': { cause: 'reason.delivery.paths-stopping', fix: 'reason.delivery.paths-stopping.fix' },
  'reference-index-migration-pending': {
    cause: 'pause.migrationPending',
    fix: 'pause.informAdmin.fix',
    adminFix: 'pause.migrationPending.fix',
    names: 'migrations',
    short: { cause: 'pause.migrationPending.short' },
  },
}

/** What a 503 of a reason this admin has words for says: how far the server is, and when to ask again. */
export interface ServerPause {
  reason: string
  done?: number
  total?: number
  failed: boolean
  retryAfterSeconds?: number
  retryable: boolean
  /** The ids of what the server waits for. */
  names?: readonly string[]
}

/** What `pauseOf` and `unknownPause` read of a failed request. */
export interface PauseTrace {
  status?: number
  reached?: boolean
  retryable?: boolean
  step?: string
  message?: string
  details?: ApiErrorDetails
}

/** The pause a failed request ran into; `null` for any other failure. */
export function pauseOf(trace: PauseTrace): ServerPause | null {
  const details = trace.details
  const reason = details?.reason
  if (
    trace.status !== 503 ||
    trace.reached === false ||
    details === undefined ||
    reason === undefined ||
    !Object.hasOwn(PAUSES, reason)
  )
    return null
  const failed: unknown = details.failed
  const member = PAUSES[reason]!.names
  const listed: unknown = member === undefined ? undefined : Reflect.get(details, member)
  const names = Array.isArray(listed) ? listed.filter((id): id is string => typeof id === 'string') : []
  return {
    ...(names.length === 0 ? {} : { names }),
    reason,
    failed: failed === true,
    retryable: trace.retryable !== false,
    ...(details.done === undefined ? {} : { done: details.done }),
    ...(details.total === undefined ? {} : { total: details.total }),
    ...(details.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: details.retryAfterSeconds }),
  }
}

/** Whether the refusal behind `pause` ends without anyone removing a cause: nothing failed, and the server runs the request later. */
export function passesByItself(pause: ServerPause | null): boolean {
  return pause !== null && pause.retryable && !pause.failed && PAUSES[pause.reason]!.lasting !== true
}

/** How far the work of `pause` is in whole percent, 99 at most; `undefined` while nothing is counted. */
export function pausePercent({ done, total }: Pick<ServerPause, 'done' | 'total'>): number | undefined {
  return done === undefined || !total ? undefined : Math.min(99, Math.max(0, Math.floor((done / total) * 100)))
}

/** The cause of `pause` in one short sentence, for a place beside one that says it in full. */
export function pauseShort(t: Translate, pause: ServerPause): string {
  const short = PAUSES[pause.reason]!.short
  if (short === undefined) return pauseText(t, pause).message
  if (pause.failed && short.failed) return t(short.failed)
  const percent = pausePercent(pause)
  return short.measured && percent !== undefined ? t(short.measured, { percent }) : t(short.cause)
}

/** The cause of `pause` and what to do about it. `files` words it for the media library, where a move to the trash stays possible. */
export function pauseText(
  t: Translate,
  pause: ServerPause,
  files = false,
): ReasonText & Pick<FailureParts, 'technical'> {
  const known = PAUSES[pause.reason]!
  const words = pause.failed && known.failed ? known.failed : known
  const percent = pausePercent(pause)
  const full =
    words === known && known.measured && percent !== undefined ? t(known.measured, { percent }) : t(words.cause)
  const cause = files && known.short ? `${pauseShort(t, pause)} ${t('pause.noFinalDelete')}` : full
  const manages = seesServerDetail()
  return {
    message: cause,
    fix: t((manages ? words.adminFix : undefined) ?? words.fix),
    ...(manages && pause.names ? { technical: [{ text: pause.names.join(', '), server: true }] } : {}),
  }
}

/** `text` about `pause` in the words for the media library. */
export function filesText(t: Translate, text: DisplayText, pause: ServerPause | null): DisplayText {
  if (pause === null) return text
  const [full, files] = [pauseText(t, pause).message, pauseText(t, pause, true).message]
  return withMessage(text, (message) => message.replace(full, files))
}

/** `text` for a view that asks again by itself: where only waiting helps, it says after the cause that the view updates, and gives no fix. */
export function watchedText(t: Translate, text: DisplayText, pause: ServerPause | null): DisplayText {
  const asks = pause !== null && !pause.failed && pause.retryable && pause.retryAfterSeconds !== undefined
  if (!asks) return text
  const { fix: _fix, ...rest } = partsOf(text)
  return compactText({ ...rest, message: `${rest.message} ${t('pause.auto')}` })
}

/** Whether `reason` is one of the pauses this admin has words for. */
export function isPauseReason(reason: string): boolean {
  return Object.hasOwn(PAUSES, reason)
}
