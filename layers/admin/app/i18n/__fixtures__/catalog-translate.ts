import { de } from '../de'
import { en } from '../en'
import { translate } from '../translate'

const catalogs: Record<string, Record<string, string>> = { en, de }

/** A `t` over the shipped catalog of `lang` with the lookup of `useT`, without Nuxt. */
export function catalogTranslate(lang: 'en' | 'de' = 'en') {
  return (key: string, params?: Record<string, unknown>): string => translate(catalogs[lang] ?? en, en, key, params)
}

/** The text the shipped catalog of `lang` holds for `key`, without the fallback of the lookup. */
export function catalogEntry(lang: 'en' | 'de', key: string): string | undefined {
  return catalogs[lang]?.[key]
}
