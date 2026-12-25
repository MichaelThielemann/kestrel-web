import type { Translate } from '../actions/types'
import { seesServerDetail, type ReasonText } from './reason-text'

/** The cause of an answered server error that states no reason: where the details are, or for an account that may not manage the system, whom to ask. */
export function unexpectedServerError(t: Translate): ReasonText {
  const message = t('reason.serverError')
  return seesServerDetail() ? { message: `${message} ${t('reason.details.admin')}` } : { message, fix: t('reason.details.editor') }
}
