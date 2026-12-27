import type { ApiFieldError } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'

export interface TakenAddress {
  /** Whether the empty address was meant as the start page's. */
  startPage: boolean
  path: string
  locale: string
  /** The entry that holds the path; `undefined` for a reader who may not read it. */
  holder: string | undefined
}

/** Whether `entry` refuses an address that only another one replaces, and says why: another entry holds it, the system uses it, or it starts with a language code. */
export function needsOtherAddress(entry: ApiFieldError): entry is ApiFieldError & { locale: string } {
  const { reason, path, locale, reservedPath, segment } = entry
  if (locale === undefined) return false
  return (
    (reason === 'taken' && path !== undefined) ||
    (reason === 'reserved' && path !== undefined && reservedPath !== undefined) ||
    (reason === 'locale' && segment !== undefined)
  )
}

/** What a taken address is said to be, under its field and in the notice of a refused save alike. */
export function takenAddress(
  t: Translate,
  { startPage, path, locale, holder }: TakenAddress,
): { message: string; fix: string } {
  const values = { path, locale: locale.toUpperCase() }
  if (startPage)
    return {
      message:
        holder === undefined
          ? t('field.slug.homeTakenUnnamed', values)
          : t('field.slug.homeTaken', { ...values, label: holder }),
      fix: t('field.slug.homeTaken.fix'),
    }
  return {
    message: holder === undefined ? t('editor.pathTaken', values) : t('field.slug.taken', { ...values, label: holder }),
    fix: t('field.slug.taken.fix'),
  }
}
