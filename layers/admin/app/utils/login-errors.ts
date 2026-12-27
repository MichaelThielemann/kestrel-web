import { withFix, type DisplayText } from './display-text'
import { isServerBusy } from './busy-retry'
import type { Translate } from '../actions/types'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, failureDisplay } from './api-failure'

/**
 * The message the sign-in form shows for a failed sign-in step: wrong credentials or code, too many attempts, a busy server, or
 * else the generic note with the error id of the request, see `failureText`. `code` is the second-factor code
 * that was sent, if any.
 */
export function signInErrorMessage(t: Translate, e: unknown, code?: string): DisplayText {
  const reason = apiErrorCode(e)
  if (reason === 'UNAUTHENTICATED') return code === undefined ? t('login.invalid') : t('secondFactor.invalid')
  if (reason === 'RATE_LIMITED') return { message: t('login.tooMany'), fix: t('login.tooMany.fix') }
  if (isServerBusy(e))
    return withFix(failureDisplay(t, t('login.busy'), toApiError(e)), t('reason.server.body-budget.fix'))
  return failureDisplay(t, t('login.error'), toApiError(e, { write: false }))
}

/**
 * The message the password confirmation shows for a failed request: a wrong password when kestrel refused it with
 * a 400, else what failed with the error id of the request, see `apiErrorDisplay`.
 */
export function reauthErrorMessage(t: Translate, e: unknown): DisplayText {
  const err = toApiError(e)
  if (err.reached && err.status === 400) return t('reauth.wrong')
  return apiErrorDisplay(t, err, t('reauth.failed'))
}

/** Whether kestrel refused the password confirmation as a wrong password, a 400. */
export function isWrongPassword(e: unknown): boolean {
  const err = toApiError(e)
  return err.reached && err.status === 400
}

/** Whether `changePassword` was refused because the current password it was sent is wrong. */
export function isWrongCurrentPassword(e: unknown): boolean {
  const err = toApiError(e)
  return (
    err.reached && err.status === 400 && err.code === 'VALIDATION' && /current password is wrong/i.test(err.message)
  )
}
