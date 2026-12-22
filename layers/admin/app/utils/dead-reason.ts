import type { Translate } from '../actions/types'

/** The error the events queue records on a row an administrator gave up on. */
export const ABANDONED_ERROR = 'abandoned by an administrator'

/** The error of a dead delivery as the admin shows it: the catalog's sentence for a reason the queue names by a fixed text, else the recorded text. */
export function deadReasonText(t: Translate, error: string): string {
  return error === ABANDONED_ERROR ? t('events.reasonAbandoned') : error
}
