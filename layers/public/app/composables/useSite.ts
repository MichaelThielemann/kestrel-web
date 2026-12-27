import type { Ref } from 'vue'
import { defaultLocale, locales, prefixPrimary } from '~~/shared/model'
import type { AnonymousOf, PublicPageDocument } from '#kestrel-core/app/types/api'
import type { SiteSettings } from '../utils/site-settings'
import { reportRequestProblem, requestFailure } from '../utils/render-problems'
import { emptySiteSettings, toSiteSettings } from '../utils/site-settings'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useApi } from '#kestrel-core/app/composables/useApi'

export interface SiteLocaleLink {
  locale: string
  path: string
  current: boolean
}

export function splitSitePath(path: string): { locale: string; rest: string } {
  const segments = path.split('/').filter(Boolean)
  const first = segments[0]
  const isLocale = first !== undefined && (locales as readonly string[]).includes(first)
  if (isLocale && (prefixPrimary || first !== defaultLocale))
    return { locale: first, rest: `/${segments.slice(1).join('/')}` }
  return { locale: defaultLocale, rest: path }
}

/** The language the editor preview shows its page in; `null` outside the preview route, where the path decides. */
export function usePreviewSiteLocale() {
  return useState<string | null>('site:preview-locale', () => null)
}

export function useSiteLocale() {
  const route = useRoute()
  const preview = usePreviewSiteLocale()
  return computed(
    () => (route.path.startsWith('/_preview/') ? preview.value : null) ?? splitSitePath(route.path).locale,
  )
}

export function useSiteLocaleLinks() {
  return useState<SiteLocaleLink[]>('site:locale-links', () => [])
}

export function useSitePage() {
  return useState<PublicPageDocument | null>('site:page', () => null)
}

export function useSiteSettings(locale: Ref<string>) {
  const api = useApi()
  const nuxtApp = useNuxtApp()
  const path = useRoute().path
  return useAsyncData<SiteSettings>(
    () => `site:settings:${locale.value}`,
    async () => {
      try {
        return toSiteSettings(await api<AnonymousOf<'getSettings'>>('/settings', { query: { locale: locale.value } }))
      } catch (e) {
        if (apiErrorStatus(e) !== 404) {
          if (import.meta.server)
            reportRequestProblem(nuxtApp, `site settings "${locale.value}"`, path, requestFailure(e), e)
          throw e
        }
        return emptySiteSettings()
      }
    },
    { default: emptySiteSettings },
  )
}
