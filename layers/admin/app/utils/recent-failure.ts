import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'
import { readerFailure, seesServerDetail, type WordedFailure } from './reason-text'
import { unexpectedServerError } from './server-error'

/** What the list of recent failures knows of one of them. */
export interface RecentFailureSource {
  status: number
  code?: string
  message?: string
  reason?: string
  step?: string
}

const CODE_SENTENCES: Readonly<Record<string, CatalogKey>> = {
  UNAUTHENTICATED: 'reason.request.unauthenticated',
  FORBIDDEN: 'reason.request.forbidden',
  NOT_FOUND: 'reason.request.notFound',
  VALIDATION: 'reason.request.invalid',
}
const SENTENCES_ON_THEIR_OWN = new Set(['UNAUTHENTICATED', 'NOT_FOUND', 'VALIDATION'])

/**
 * The cause of one of the recent failures of the server, in the third person since it is not the reader's own request.
 * A reason reads as in `readerFailure`. Without one, a status of 500 or above reads as `unexpectedServerError`, and
 * the code (a status of 429 before it) says what is known of the request. Where it says too little, the sentence
 * points to the text of the server, or to the log without one; who may not manage the system gets no text of the
 * server and is told whom to ask instead.
 */
export function recentFailure(t: Translate, failure: RecentFailureSource): WordedFailure {
  const { status, reason, step } = failure
  const text = failure.message ?? null
  if (reason) return readerFailure(t, text, reason, step)
  const server = seesServerDetail() ? text : null
  if (status >= 500) {
    const { message, fix } = unexpectedServerError(t)
    return { cause: message, ...(fix === undefined ? {} : { fix }), server }
  }
  if (status === 429) return { cause: t('reason.request.tooMany'), server }
  const code = failure.code ?? ''
  const key = Object.hasOwn(CODE_SENTENCES, code) ? CODE_SENTENCES[code] : undefined
  if (key && SENTENCES_ON_THEIR_OWN.has(code)) return { cause: t(key), server }
  if (!seesServerDetail())
    return { cause: key ? t(key) : t('reason.unknownCause'), fix: t('reason.details.editor'), server: null }
  if (server !== null)
    return { cause: `${key ? t(key) : t('reason.noKnownReason')} ${t('reason.details.serverMessage')}`, server }
  return { cause: key ? `${t(key)} ${t('reason.details.admin')}` : t('reason.seeServerMessage'), server }
}
