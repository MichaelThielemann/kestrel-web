import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { isMarkupReason, reasonText } from './reason-text'

/** A text in HTML the server refused to read, from the `details` of its answer or of what blocks a step. */
export interface UnreadText {
  /** The reason the server gives, which the fixes of the places it is refused at are worded by. */
  reason: string
  /** The field of the entry the text stands in. */
  field: string
  /** The way from the value of the field to the text; empty where it is the value itself. */
  segments: string[]
  /** The JSON Pointer to the text in the entry. */
  pointer: string
  /** The language the text was read in, where the server names one. */
  locale?: string
  cause: string
  fix: string
}

const unescaped = (part: string): string => part.replaceAll('~1', '/').replaceAll('~0', '~')

/** The place, the cause and the fix of the text `details` say is not read; `undefined` for any other refusal. */
export function unreadText(
  t: Translate,
  details: Pick<ApiErrorDetails, 'reason' | 'path' | 'locale'> | undefined,
): UnreadText | undefined {
  const { reason, path: pointer, locale } = details ?? {}
  if (reason === undefined || !isMarkupReason(reason)) return undefined
  const { message: cause = '', fix = '' } = reasonText(t, { details: { reason } }) ?? {}
  const [field = '', ...segments] = (pointer ?? '').split('/').slice(1).map(unescaped)
  return { reason, field, segments, pointer: pointer ?? '', cause, fix, ...(locale === undefined ? {} : { locale }) }
}
