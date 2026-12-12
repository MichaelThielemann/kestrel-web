import type { Translate } from '../actions/types'
import type { PathReasonDetail } from '#kestrel-admin/types/api'

type ReasonedPreview = { path: string, reasonDetail?: PathReasonDetail | null }

/** Whether the code blames a page above the document instead of the path itself. */
export function isParentCode(code: string | undefined): code is 'parentWithoutSlug' | 'parentMissing' {
  return code === 'parentWithoutSlug' || code === 'parentMissing'
}

/** The sentence for a page above the document that has no slug in the language or is not stored; neither names the page, since a page above may be any ancestor. */
export function parentReasonText(t: Translate, code: 'parentWithoutSlug' | 'parentMissing'): string {
  return t(code === 'parentMissing' ? 'field.slug.reason.parentMissing' : 'field.slug.reason.parentWithoutSlug')
}

/**
 * The admin-language sentence for why `site-default`'s path preview says a path is not served, from the preview's
 * `reasonDetail` code and the values it carries; a code this admin does not know reads as an address that cannot be used.
 */
export function pathReasonText(t: Translate, preview: ReasonedPreview | null | undefined): string {
  const detail = preview?.reasonDetail
  if (detail === null || detail === undefined) return t('field.slug.reason.unknown')
  if (isParentCode(detail.code)) return parentReasonText(t, detail.code)
  switch (detail.code) {
    case 'locale':
      return detail.segment === undefined ? t('field.slug.reason.unknown') : t('field.slug.reason.locale', { slug: detail.segment })
    case 'reserved':
      return detail.reservedPath === undefined || preview?.path === '' ? t('field.slug.reason.unknown') : t('field.slug.reason.reserved', { path: preview?.path ?? '', reserved: detail.reservedPath })
    case 'taken':
      return t('field.slug.reason.taken')
    default:
      return t('field.slug.reason.unknown')
  }
}
