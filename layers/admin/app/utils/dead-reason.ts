import type { Translate } from '../actions/types'
import { wordedFailure, type WordedFailure } from './reason-text'

/** The reason of a dead delivery as the admin shows it: the catalog's sentence for a reason the queue names, else the recorded error. */
export function deadReasonText(
  t: Translate,
  dead: { reason: 'abandoned' | 'crashed' | 'failed'; error: string },
): string {
  if (dead.reason === 'abandoned') return t('events.reasonAbandoned')
  if (dead.reason === 'crashed') return t('events.reasonCrashed')
  return dead.error
}

/** `deadReasonText` with the cause and fix of the reason the failed delivery names. */
export function deadFailure(
  t: Translate,
  dead: Parameters<typeof deadReasonText>[1] & { failure?: { reason?: string; step?: string } },
): WordedFailure {
  const text = deadReasonText(t, dead)
  return dead.reason === 'failed'
    ? wordedFailure(t, text, dead.failure?.reason, dead.failure?.step)
    : { cause: text, server: null }
}
