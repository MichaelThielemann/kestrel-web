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

/** Whether `entry` refuses an address another entry holds, and names it. */
export const isTaken = (entry: ApiFieldError): entry is ApiFieldError & { path: string, locale: string } => entry.reason === 'taken' && entry.path !== undefined && entry.locale !== undefined

/** What a taken address is said to be, under its field and in the notice of a refused save alike. */
export function takenAddress(t: Translate, { startPage, path, locale, holder }: TakenAddress): { message: string, fix: string } {
  const values = { path, locale: locale.toUpperCase() }
  if (startPage) return { message: holder === undefined ? t('field.slug.homeTakenUnnamed', values) : t('field.slug.homeTaken', { ...values, label: holder }), fix: t('field.slug.homeTaken.fix') }
  return { message: holder === undefined ? t('editor.pathTaken', values) : t('field.slug.taken', { ...values, label: holder }), fix: t('field.slug.taken.fix') }
}
