import type { Translate } from '../actions/types'
import type { PathReasonDetail } from '#kestrel-admin/types/api'

type ReasonedPreview = { path: string, reasonDetail?: PathReasonDetail | null }

/** Whether the code of `reasonDetail` blames the page above the document instead of the path itself. */
export function isParentReason(detail: PathReasonDetail | null | undefined): detail is PathReasonDetail & { code: 'parentWithoutSlug' | 'parentMissing' } {
  return detail?.code === 'parentWithoutSlug' || detail?.code === 'parentMissing'
}

/** The sentence for a page above the document that has no slug in the language or is not stored; the title names the page only for a missing slug, since a page that is not stored has none. */
export function parentReasonText(t: Translate, code: 'parentWithoutSlug' | 'parentMissing', parent?: string): string {
  if (code === 'parentMissing') return t('field.slug.reason.parentMissing')
  return parent === undefined ? t('field.slug.reason.parentWithoutSlug') : t('field.slug.reason.parentWithoutSlugNamed', { parent })
}

/**
 * The admin-language sentence for why `site-default`'s path preview says a path is not served, from the preview's
 * `reasonDetail` code and the values it carries. `parent` is the title of the page above the document when the form
 * knows it; a code this admin does not know reads as a path that cannot be used.
 */
export function pathReasonText(t: Translate, preview: ReasonedPreview | null | undefined, parent?: string): string {
  const detail = preview?.reasonDetail
  if (detail === null || detail === undefined) return t('field.slug.reason.unknown')
  switch (detail.code) {
    case 'locale':
      return detail.segment === undefined ? t('field.slug.reason.unknown') : t('field.slug.reason.locale', { slug: detail.segment })
    case 'reserved':
      return detail.reservedPath === undefined || preview?.path === '' ? t('field.slug.reason.unknown') : t('field.slug.reason.reserved', { path: preview?.path ?? '', reserved: detail.reservedPath })
    case 'taken':
      return t('field.slug.reason.taken')
    case 'parentWithoutSlug':
    case 'parentMissing':
      return parentReasonText(t, detail.code, parent)
    default:
      return t('field.slug.reason.unknown')
  }
}

/**
 * The sentence for the parent field of a refused save when the path preview, asked for the form's values, blames the
 * page above; `undefined` when it blames something else.
 */
export function parentProblemText(t: Translate, preview: ReasonedPreview | null | undefined, parent?: string): string | undefined {
  const detail = preview?.reasonDetail
  return isParentReason(detail) ? parentReasonText(t, detail.code, parent) : undefined
}
