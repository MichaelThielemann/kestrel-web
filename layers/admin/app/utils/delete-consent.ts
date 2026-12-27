import type { ApiErrorDetails, DeleteRefusal } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { formatCount } from './count-format'
import type { DisplayText, FailureParts } from './display-text'
import { pluralRule } from './validation-text'

/** What a delete agrees to, as the numbers the server compares with what it finds: the entries that lose a reference and those that lose their address. */
export interface DeleteConsent {
  breakReferences?: number
  breakAddresses?: number
}

/** What the server counts beside the referrers of an entry: all of them, those the account may not read, and the entries that would lose their address. */
export interface DeleteCounts {
  total?: number | undefined
  hidden?: number | undefined
  losing?: number | undefined
}

const isConsent = (name: string | undefined): name is keyof DeleteConsent =>
  name === 'breakReferences' || name === 'breakAddresses'

/** Whether the server deletes in spite of `refusal` once the delete agrees to a number. */
export const takesConsent = (refusal: Pick<DeleteRefusal, 'consent'>): boolean => isConsent(refusal.consent)

/** What a delete has to agree to so that none of `refusals` stops it, with the numbers of the check. */
export function consentTo(refusals: readonly DeleteRefusal[], counts: DeleteCounts | undefined): DeleteConsent {
  const asked = new Set(refusals.map(({ consent }) => consent))
  return {
    ...(asked.has('breakReferences')
      ? { breakReferences: counts?.total ?? refusals.filter(({ consent }) => consent === 'breakReferences').length }
      : {}),
    ...(asked.has('breakAddresses')
      ? { breakAddresses: counts?.losing ?? refusals.filter(({ reason }) => reason === 'child').length }
      : {}),
  }
}

/** Whether a refusal says that the delete needs another number than the one it agreed to. */
export const asksConsent = (details: ApiErrorDetails | undefined): boolean => isConsent(details?.consent)

/** Why an entry of a run was not deleted when it asked for consent, with the entries the server counted. */
export function consentCause(t: Translate, details: ApiErrorDetails | undefined): FailureParts | null {
  const consent = details?.consent
  if (!isConsent(consent)) return null
  const n = details?.total ?? 0
  const fix = t('list.deleteChanged.fix')
  if (n === 0) return { message: t('reason.site.mount'), fix }
  const key = consent === 'breakReferences' ? 'error.referenced' : 'error.losing'
  return { message: t(`${key}_${n === 1 ? 'one' : 'other'}`, { n }), fix }
}

/** Why a delete that agreed to `agreed` was refused: more is affected than the check found. `null` for another refusal. */
export function consentRefused(
  t: Translate,
  lang: string,
  details: ApiErrorDetails | undefined,
  agreed: DeleteConsent = {},
): DisplayText | null {
  const consent = details?.consent
  if (!isConsent(consent)) return null
  const [n, before] = [details?.total ?? 0, agreed[consent] ?? 0]
  const key = consent === 'breakReferences' ? 'list.deleteChanged' : 'list.deleteChangedAddresses'
  return {
    message: t(`${key}_${pluralRule(lang, n)}`, { n: formatCount(n, lang), m: formatCount(before, lang) }),
    fix: t('list.deleteChanged.fix'),
  }
}
