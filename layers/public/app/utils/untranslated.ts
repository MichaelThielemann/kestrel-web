import { localePath } from '#kestrel-core/app/utils/locale-path'
import type { PublicPageDocument } from '#kestrel-core/app/types/api'

export function isUntranslated(doc: PublicPageDocument, locale: string): boolean {
  return doc._translations !== undefined && doc._translations[locale] !== true
}

export function primaryPathOf(
  doc: PublicPageDocument,
  defaultLocale: string,
  prefixPrimary: boolean,
  homeSlug: string,
): string {
  const path = doc._paths?.[defaultLocale]
  if (typeof path === 'string') return path
  const slug = doc.slug === homeSlug ? '/' : `/${doc.slug}`
  return localePath(slug, defaultLocale, defaultLocale, prefixPrimary)
}
