import { de } from './de'
import { en } from './en'

const catalogs: Record<string, Record<string, string>> = { en, de }

/** A `t` over the shipped catalog of `lang`, without Nuxt: the key itself when the catalog has none. */
export function catalogTranslate(lang: 'en' | 'de' = 'en') {
  return (key: string, params?: Record<string, unknown>): string =>
    (catalogs[lang]?.[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) => (params?.[name] != null ? String(params[name]) : match))
}
