import type { Translate } from '../actions/types'

/** The reason of a dead delivery as the admin shows it: the catalog's sentence for a reason the queue names, else the recorded error. */
export function deadReasonText(t: Translate, dead: { reason: 'abandoned' | 'crashed' | 'failed', error: string }): string {
  if (dead.reason === 'abandoned') return t('events.reasonAbandoned')
  if (dead.reason === 'crashed') return t('events.reasonCrashed')
  return dead.error
}
