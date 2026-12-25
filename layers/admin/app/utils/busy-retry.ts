import { toApiError } from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'

/** How often an upload the server had no room for is sent again by itself. */
export const BUSY_RETRIES = 5

/** One repeat of an upload the server had no room for: `waiting` until it is sent, counted from 1 in `attempt`. */
export interface BusyRetry {
  attempt: number
  attempts: number
  waiting: boolean
}

const WAIT_SECONDS = 5
const SPREAD_MS = 2000

/**
 * Whether kestrel refused a request because the bodies of other requests took up the memory set aside for them. It
 * decides that before the pipeline of the request runs, so nothing of the request took effect.
 */
export function isServerBusy(e: unknown): boolean {
  const { status, reached, details } = toApiError(e)
  return reached && status === 503 && details?.reason === 'body-budget'
}

/** Milliseconds until a refused upload is sent again: the wait the answer names, plus up to two seconds at random, so that several editors do not come back at the same moment. */
export function busyWaitMs(e: unknown, random: () => number = Math.random): number {
  const named = toApiError(e).details?.retryAfterSeconds
  const seconds = typeof named === 'number' && named > 0 ? named : WAIT_SECONDS
  return seconds * 1000 + Math.round(random() * SPREAD_MS)
}

/** Which repeat an upload waits for or sends; the same text for both, so that its number of lines stays. */
export const busyRetryText = (t: Translate, retry: BusyRetry): string =>
  t('upload.busy.repeat', { n: retry.attempt, total: retry.attempts })
