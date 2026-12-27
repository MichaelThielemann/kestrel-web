<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import type { LayoutKey } from '#app'
import { defaultLocale, homeSlug, locales, prefixPrimary } from '~~/shared/model'
import * as siteModel from '~~/shared/model'
import { untranslatedPagesOf } from '../utils/site-model-defaults'
import { isUntranslated, primaryPathOf } from '../utils/untranslated'
import { resolvePageLayout } from '../utils/page-layout'
import {
  isPageResponse,
  isRedirectResponse,
  isRouteHint,
  redirectCacheControl,
  redirectNavigation,
} from '../utils/site-redirect'
import { sitePath } from '../utils/site-path'
import { absoluteUrl, canonicalUrl } from '#kestrel-core/app/utils/canonical'
import { toPublicSiteResponse } from '../utils/public-shapes'
import type { PublicPageDocument, PublicSiteResponse, SiteResponse } from '#kestrel-core/app/types/api'
import { boundaryCast } from '#kestrel/cast'
import { apiErrorRequestId, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { originOf } from '#kestrel-core/app/utils/error-origin'
import { collectionOf, useCollectionView } from '../composables/useCollectionView'
import { metaDescription } from '../utils/site-settings'
import { siteTitleTemplate } from '../utils/site-title'
import { useApi } from '#kestrel-core/app/composables/useApi'
import { useMediaItem } from '../composables/useMediaItem'
import { useSiteLocale, useSiteLocaleLinks, useSitePage, useSiteSettings } from '../composables/useSite'

definePageMeta({ key: (route) => route.path, layout: false })

const PAGES_COLLECTION = 'pages'

const route = useRoute()
const locale = useSiteLocale()
const api = useApi()

const scope = getCurrentScope()
const { data, error, refresh } = await useAsyncData(
  () => `site:${sitePath(route.path)}`,
  async (): Promise<SiteResponse> => {
    const path = sitePath(route.path)
    const answer = await api<SiteResponse>(`/site${path}`)
    if (!isRouteHint(answer)) return answer
    const document = await api<SiteResponse>(`/routes/${answer.route.type}${path}`)
    return 'id' in document ? { ...document, _collection: answer.route.type } : document
  },
  { transform: toPublicSiteResponse },
)
const ownPath = route.path
const router = useRouter()
const gone = (): boolean => !scope?.active || router.currentRoute.value.path !== ownPath
const abandoned = import.meta.client && !data.value && !error.value
if (abandoned && !gone()) await refresh()
const response = boundaryCast<Ref<PublicSiteResponse | null | undefined>>(data, 'host')
const redirectHit = response.value && isRedirectResponse(response.value) ? response.value.redirect : null

if (redirectHit) {
  const cacheControl = redirectCacheControl(redirectHit)
  if (cacheControl !== null) useRequestEvent()?.node.res.setHeader('cache-control', cacheControl)
  await navigateTo(...redirectNavigation(redirectHit))
}

const page = computed<PublicPageDocument | null>(() =>
  response.value && isPageResponse(response.value) ? response.value : null,
)
const collection = computed(() => collectionOf(page.value) ?? PAGES_COLLECTION)
const collectionView = useCollectionView(() => collection.value)
// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- resolvePageLayout may return a stale/unregistered name on purpose; NuxtLayout's fallback prop renders "default" when it isn't a real LayoutKey
const pageLayout = computed(() => resolvePageLayout(page.value?.layout) as LayoutKey)

const navigatedAway = abandoned && !data.value && !error.value && gone()

if (!redirectHit && !page.value && !navigatedAway) {
  const failure = originOf(error.value)
  const status = apiErrorStatus(failure)
  throw createError({
    statusCode: status >= 400 ? status : 404,
    statusMessage: status >= 500 ? 'Site unavailable' : 'Page not found',
    ...(status >= 500
      ? { data: { requestId: apiErrorRequestId(failure instanceof Error ? failure.cause : undefined) } }
      : {}),
    fatal: true,
  })
}

if (page.value && isUntranslated(page.value, locale.value)) {
  if (untranslatedPagesOf(siteModel) === 'redirect') {
    await navigateTo(primaryPathOf(page.value, defaultLocale, prefixPrimary, homeSlug), { redirectCode: 302 })
  } else {
    throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
  }
}

const localeLinks = computed<SiteLocaleLink[]>(() => {
  const doc = page.value
  if (!doc) return []
  return locales.flatMap((target): SiteLocaleLink[] => {
    if (target === locale.value) return [{ locale: target, path: route.path, current: true }]
    const path = doc._paths?.[target]
    if (doc._translations?.[target] !== true || typeof path !== 'string') return []
    return [{ locale: target, path, current: false }]
  })
})

const shared = useSiteLocaleLinks()
watchEffect(() => {
  shared.value = localeLinks.value
})

const sharedPage = useSitePage()
watchEffect(() => {
  sharedPage.value = page.value
})

const siteUrl = useRuntimeConfig().public.siteUrl
const [{ data: siteSettings }, { data: shareItem }] = await Promise.all([
  useSiteSettings(locale),
  useMediaItem(() => page.value?.shareImage ?? null, locale),
])
const canonical = computed(() => {
  const own = page.value?._paths?.[locale.value]
  return canonicalUrl(siteUrl, typeof own === 'string' ? own : sitePath(route.path))
})
useHead(() => {
  const seo = page.value?.seo ?? {}
  const title = seo.title || titleText(page.value?.title)
  const description = metaDescription(seo.description, siteSettings.value?.description)
  const image = shareItem.value ? absoluteUrl(siteUrl, shareItem.value.path) : ''
  const siteName = siteSettings.value?.title
  return {
    htmlAttrs: { lang: locale.value },
    titleTemplate: siteTitleTemplate(
      siteSettings.value?.title,
      siteSettings.value?.titleSeparator,
      siteSettings.value?.titlePosition,
    ),
    title,
    link: canonical.value ? [{ rel: 'canonical', href: canonical.value, tagPriority: 'high' }] : [],
    meta: [
      ...(description
        ? [
            { name: 'description', content: description },
            { property: 'og:description', content: description },
          ]
        : []),
      ...(seo.noindex ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
      { property: 'og:title', content: title },
      { property: 'og:type', content: 'website' },
      ...(canonical.value ? [{ property: 'og:url', content: canonical.value, tagPriority: 'high' as const }] : []),
      ...(siteName ? [{ property: 'og:site_name', content: siteName, tagPriority: 'high' as const }] : []),
      ...(image
        ? [
            { property: 'og:image', content: image },
            { name: 'twitter:card', content: 'summary_large_image' },
          ]
        : []),
    ],
  }
})
</script>

<template>
  <NuxtLayout :name="pageLayout" fallback="default">
    <component :is="collectionView" v-if="page && collectionView" :document="page" :collection="collection" />
    <article
      v-else-if="page"
      class="site-page"
      :data-collection="collection === PAGES_COLLECTION ? undefined : collection"
    >
      <KestrelBlockRenderer :nodes="page.body ?? []" />
    </article>
  </NuxtLayout>
</template>
