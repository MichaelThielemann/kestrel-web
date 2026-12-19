import { en } from './en'
import { de } from './de'
import { ADMIN_FIELD_TYPES } from '#kestrel-core/field-type-names'
import { isFieldTypeKey, type AdminI18n, type Catalog } from './define'

export interface MergedAdminI18n {
  catalogs: Record<string, Catalog>
  langs: string[]
  unknownKeys: Record<string, string[]>
}

export function mergeAdminI18n(overrides: AdminI18n, fieldTypeNames: readonly string[] = ADMIN_FIELD_TYPES): MergedAdminI18n {
  const catalogs: Record<string, Catalog> = { en: { ...en }, de: { ...de } }
  const langs = ['en', 'de']
  const unknownKeys: Record<string, string[]> = {}

  const shippedTag = (lang: string): string => (lang.toLowerCase() in catalogs ? lang.toLowerCase() : lang)
  const isRegionalOfShipped = (lang: string): boolean => !(shippedTag(lang) in catalogs) && (lang.split('-')[0]?.toLowerCase() ?? '') in catalogs && lang.includes('-')
  const entries = Object.entries(overrides).map(([lang, strings]) => [shippedTag(lang), strings] as const)
  const ordered = [...entries.filter(([lang]) => !isRegionalOfShipped(lang)), ...entries.filter(([lang]) => isRegionalOfShipped(lang))]

  for (const [lang, strings] of ordered) {
    if (!(lang in catalogs)) {
      catalogs[lang] = isRegionalOfShipped(lang) ? { ...catalogs[lang.split('-')[0]?.toLowerCase() ?? 'en'] } : {}
      langs.push(lang)
    }
    const catalog = catalogs[lang] ?? {}
    const unknown: string[] = []
    for (const [key, value] of Object.entries(strings)) {
      if (value === undefined) continue
      if (!(key in en) && !isFieldTypeKey(key, fieldTypeNames)) unknown.push(key)
      catalog[key] = value
    }
    if (unknown.length > 0) unknownKeys[lang] = [...(unknownKeys[lang] ?? []), ...unknown]
  }

  return { catalogs, langs, unknownKeys }
}
