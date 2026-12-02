import type { MaybeRefOrGetter } from 'vue'
import siteI18n from '#kestrel/consumer-site-i18n'
import type { SiteTextKey } from '#kestrel-core/app/utils/site-i18n'
import { defaultLocale } from '~~/shared/model'
import { resolveSiteText, siteTextLang, type ResolvedSiteText } from '../utils/site-texts'

/** The frame texts for a page in `locale`: `text(key)` and the `lang(key)` its element needs when a fallback language supplied it. */
export function useSiteTexts(locale: MaybeRefOrGetter<string>) {
  const resolve = (key: SiteTextKey): ResolvedSiteText => resolveSiteText(key, toValue(locale), defaultLocale, siteI18n)
  return {
    resolve,
    text: (key: SiteTextKey): string => resolve(key).text,
    lang: (key: SiteTextKey): string | undefined => siteTextLang(resolve(key), toValue(locale)),
  }
}
