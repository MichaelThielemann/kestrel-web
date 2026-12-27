import { boundaryCast } from '#kestrel/cast'
import type { Translate } from '../actions/types'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { CatalogKey } from '../i18n/define'
import { gapGroups } from './gap-places'

const REASONS: readonly string[] = ['ownSlugMissing', 'translationIncomplete']

/** Whether the `reason` of a field error says that a language cannot go live. */
export const isLanguageRefusal = (reason: string | undefined): boolean =>
  reason !== undefined && REASONS.includes(reason)

/**
 * The sentence for the languages the server keeps from going live, each of them named, and what to do about it;
 * `undefined` for any other failure.
 */
export function languageRefusal(
  t: Translate,
  details: ApiErrorDetails | undefined,
): { message: string; fix: string } | undefined {
  const refused = (details?.fields ?? []).filter((entry) => isLanguageRefusal(entry.reason))
  const [first] = refused
  if (details === undefined || first === undefined) return undefined
  const reason =
    first.reason === 'ownSlugMissing'
      ? 'ownSlugMissing'
      : details.reason === 'incomplete' || details.reason === 'translationFieldsEmpty'
        ? details.reason
        : 'translationIncomplete'
  const { gaps } = boundaryCast<{ gaps?: unknown }>(details, 'json')
  const locales = [
    ...new Set([...refused, ...gapGroups(gaps)].flatMap(({ locale }) => (locale ? [locale.toUpperCase()] : []))),
  ].join(', ')
  const key: CatalogKey = `reason.site.${reason}`
  if (!locales) return { message: t(key), fix: t(`${key}.fix`) }
  return { message: t(`languageRefusal.${reason}`, { locales }), fix: t(`languageRefusal.${reason}.fix`, { locales }) }
}
