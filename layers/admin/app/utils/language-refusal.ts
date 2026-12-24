import type { Translate } from '../actions/types'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { CatalogKey } from '../i18n/define'

/** The sentence for a language the server keeps from going live, and what to do about it; `undefined` for any other failure. */
export function languageRefusal(t: Translate, details: ApiErrorDetails | undefined): { message: string, fix: string } | undefined {
  const field = details?.fields?.find((entry) => entry.reason === 'ownSlugMissing' || entry.reason === 'translationIncomplete')
  if (field === undefined) return undefined
  const locale = field.locale?.toUpperCase()
  const reason = field.reason === 'ownSlugMissing' ? 'ownSlugMissing' : details?.reason === 'incomplete' || details?.reason === 'translationFieldsEmpty' ? details.reason : 'translationIncomplete'
  const key: CatalogKey = `reason.site.${reason}`
  if (!locale) return { message: t(key), fix: t(`${key}.fix`) }
  return { message: t(`languageRefusal.${reason}`, { locale }), fix: t(`languageRefusal.${reason}.fix`, { locale }) }
}
