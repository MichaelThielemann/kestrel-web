<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import type { LayoutKey } from '#app'
import { defaultLocale } from '~~/shared/model'
import * as siteModel from '~~/shared/model'
import { countHiddenBlocks } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import { fillSiteText, siteTextLang } from '../../utils/site-texts'
import { withoutHiddenBlocks } from '../../utils/public-shapes'
import { previewBannerOf } from '../../utils/site-model-defaults'
import { resolvePageLayout } from '../../utils/page-layout'
import type { PublicPageDocument } from '#kestrel-core/app/types/api'
import { metaDescription } from '../../utils/site-settings'
import type { SiteTextKey } from '#kestrel-core/app/utils/site-i18n'
import { parsePreviewMessage, readyMessage, selectMessage } from '#kestrel-core/app/utils/preview-messages'
import { previewPageDocument, readPreviewSnapshot, subscribePreview } from '#kestrel-core/app/utils/preview-channel'
import { siteTitleTemplate } from '../../utils/site-title'
import { useCollectionView } from '../../composables/useCollectionView'
import { usePreviewSiteLocale, useSitePage, useSiteSettings } from '../../composables/useSite'
import { useSiteTexts } from '../../composables/useSiteTexts'
import { BLOCK_ERROR_MARK } from '../../utils/block-error-mark'
import { isEventError } from '../../utils/event-error'
import { MISSING_IMAGE_LANG, MISSING_IMAGE_PLACEHOLDER } from '../../utils/missing-image'

definePageMeta({ key: (route) => route.fullPath, layout: false })

const route = useRoute()
const key = computed(() => String(route.params.key ?? 'new'))
const isEmbed = computed(() => route.query.embed === '1')
const previewBanner = previewBannerOf(siteModel)
const showBanner = computed(() => previewBanner && (!isEmbed.value || (import.meta.client && window.parent === window)))

const snapshot = ref<PreviewSnapshot | null>(null)
const canSelect = computed(() => isEmbed.value && snapshot.value?.readOnly !== true)
provide(
  MISSING_IMAGE_PLACEHOLDER,
  computed(() => snapshot.value?.readOnly === true),
)
const content = ref<HTMLElement | null>(null)
const selectedId = ref<string | null>(null)
const selectedLabel = ref<string | undefined>(undefined)

const previewLocale = computed(() => snapshot.value?.locale ?? defaultLocale)
const editorLang = computed(() => snapshot.value?.blockNames?.lang ?? previewLocale.value)
const { resolve } = useSiteTexts(editorLang)
const texts = {
  text: (textKey: SiteTextKey): string => resolve(textKey).text,
  lang: (textKey: SiteTextKey): string | undefined => siteTextLang(resolve(textKey), previewLocale.value),
}
provide(MISSING_IMAGE_LANG, editorLang)
const layoutLocale = usePreviewSiteLocale()
watchEffect(() => {
  layoutLocale.value = previewLocale.value
})
const causeText = (textKey: 'previewBlockCause' | 'previewBlockSource') => ({
  text: texts.text(textKey),
  lang: texts.lang(textKey),
})
provide(
  BLOCK_ERROR_MARK,
  computed(() => ({
    label: texts.text('previewBlockError'),
    lang: texts.lang('previewBlockError'),
    causes: { block: causeText('previewBlockCause'), source: causeText('previewBlockSource') },
    names: snapshot.value?.blockNames,
  })),
)
const unknownBlockText = computed(() => texts.text('previewUnknownBlock'))
const unknownLabel = (type: string): string => fillSiteText(unknownBlockText.value, { type })

const fullPage = computed<PublicPageDocument | null>(() => {
  const doc = snapshot.value?.document
  if (!doc) return null
  return previewPageDocument(doc)
})
const hiddenCount = computed(() => (Array.isArray(fullPage.value?.body) ? countHiddenBlocks(fullPage.value.body) : 0))
const page = computed<PublicPageDocument | null>(() => {
  const doc = fullPage.value
  if (!doc || isEmbed.value || !Array.isArray(doc.body) || hiddenCount.value === 0) return doc
  return { ...doc, body: withoutHiddenBlocks(doc.body) }
})
const hiddenNoticeKey = computed(() => (hiddenCount.value === 1 ? 'previewHiddenBlocksOne' : 'previewHiddenBlocks'))
const hiddenNotice = computed(() =>
  isEmbed.value || hiddenCount.value === 0
    ? ''
    : fillSiteText(texts.text(hiddenNoticeKey.value), { count: String(hiddenCount.value) }),
)
// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- resolvePageLayout may return a stale/unregistered name on purpose; NuxtLayout's fallback prop renders "default" when it isn't a real LayoutKey
const pageLayout = computed(() => resolvePageLayout(page.value?.layout) as LayoutKey)

const layoutFailed = ref(false)
onErrorCaptured((error, _instance, info) => {
  if (isEventError(info)) return
  console.error('The layout of the preview could not be rendered:', error)
  layoutFailed.value = true
  return false
})
watch([pageLayout, snapshot], () => {
  layoutFailed.value = false
})

const collection = computed(() => snapshot.value?.collection ?? 'pages')
const collectionView = useCollectionView(() => collection.value)

const sharedPage = useSitePage()
watchEffect(() => {
  sharedPage.value = page.value
})

function stripKestrelHrefs(): void {
  if (!content.value) return
  for (const a of content.value.querySelectorAll<HTMLAnchorElement>('a[href^="kestrel:"]')) a.setAttribute('href', '#')
}

function onSelect(id: string | null): void {
  if (!canSelect.value) return
  selectedId.value = id
  window.parent.postMessage(selectMessage(id), window.location.origin)
}

function onWindowMessage(event: MessageEvent): void {
  if (event.source !== window.parent) return
  const message = parsePreviewMessage(event, window.location.origin)
  if (message?.type === 'kestrel-preview:selected') {
    selectedId.value = message.id
    selectedLabel.value = message.label
  } else if (message?.type === 'kestrel-preview:zoom')
    document.documentElement.style.setProperty('--kestrel-preview-zoom', String(message.scale))
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target
  const anchor = target instanceof Element ? target.closest('a[href]') : null
  if (anchor) event.preventDefault()
  if (selectedId.value !== null && !(target instanceof Element && target.closest('.block-marker'))) onSelect(null)
}

let unsubscribe: (() => void) | null = null
onMounted(() => {
  snapshot.value = readPreviewSnapshot(key.value)
  unsubscribe = subscribePreview(key.value, (next) => {
    snapshot.value = next
  })
  if (isEmbed.value) {
    document.documentElement.classList.add('kestrel-embed')
    window.addEventListener('message', onWindowMessage)
    document.addEventListener('click', onDocumentClick, true)
    window.parent.postMessage(readyMessage(), window.location.origin)
  }
})
onUnmounted(() => {
  layoutLocale.value = null
  unsubscribe?.()
  unsubscribe = null
  window.removeEventListener('message', onWindowMessage)
  document.removeEventListener('click', onDocumentClick, true)
  document.documentElement.classList.remove('kestrel-embed')
  document.documentElement.style.removeProperty('--kestrel-preview-zoom')
})

watch(
  () => snapshot.value?.document.body,
  () => nextTick(stripKestrelHrefs),
  { deep: true },
)

const { data: siteSettings } = await useSiteSettings(previewLocale)
useHead(() => {
  const seo = page.value?.seo ?? {}
  const description = metaDescription(seo.description, siteSettings.value?.description)
  return {
    htmlAttrs: { lang: previewLocale.value },
    titleTemplate: siteTitleTemplate(
      siteSettings.value?.title,
      siteSettings.value?.titleSeparator,
      siteSettings.value?.titlePosition,
    ),
    title: seo.title || titleText(page.value?.title),
    meta: [
      { name: 'robots', content: 'noindex' },
      ...(description
        ? [
            { name: 'description', content: description },
            { property: 'og:description', content: description },
          ]
        : []),
    ],
  }
})
</script>

<template>
  <div v-if="layoutFailed" class="preview-page preview-page__failed" role="alert">
    <strong :lang="texts.lang('previewLayoutError')">{{ texts.text('previewLayoutError') }}</strong>
    <p :lang="texts.lang('previewLayoutFix')">{{ texts.text('previewLayoutFix') }}</p>
  </div>
  <NuxtLayout v-else :name="pageLayout" fallback="default">
    <div v-if="page && collectionView" class="preview-page">
      <p v-if="showBanner" class="preview-page__banner" role="status" :lang="texts.lang('previewBanner')">
        {{ texts.text('previewBanner') }}
      </p>
      <p v-if="hiddenNotice" class="preview-page__banner" :lang="texts.lang(hiddenNoticeKey)">{{ hiddenNotice }}</p>
      <component :is="collectionView" :document="page" :collection="collection" />
    </div>
    <article v-else-if="page" class="site-page preview-page">
      <p v-if="showBanner" class="preview-page__banner" role="status" :lang="texts.lang('previewBanner')">
        {{ texts.text('previewBanner') }}
      </p>
      <p v-if="hiddenNotice" class="preview-page__banner" :lang="texts.lang(hiddenNoticeKey)">{{ hiddenNotice }}</p>
      <div ref="content">
        <KestrelBlockRenderer
          :nodes="page.body ?? []"
          :editable="canSelect"
          :selected-id="selectedId"
          :selected-label="selectedLabel"
          :unknown-label="unknownLabel"
          :error-label="texts.text('previewBlockError')"
          :unknown-lang="texts.lang('previewUnknownBlock')"
          :error-lang="texts.lang('previewBlockError')"
          :hidden-label="texts.text('previewHiddenBlock')"
          :hidden-lang="texts.lang('previewHiddenBlock')"
          @select="onSelect"
        />
      </div>
    </article>
    <div v-else class="preview-page preview-page__empty">
      <p v-if="showBanner" class="preview-page__banner" role="status" :lang="texts.lang('previewBanner')">
        {{ texts.text('previewBanner') }}
      </p>
      <h1 :lang="texts.lang('previewMissingTitle')">{{ texts.text('previewMissingTitle') }}</h1>
      <p :lang="texts.lang('previewMissingBody')">{{ texts.text('previewMissingBody') }}</p>
    </div>
  </NuxtLayout>
</template>

<style scoped lang="scss">
.preview-page {
  &__banner {
    margin: 0;
    padding: var(--space-2) var(--space-4);
    background: var(--color-surface-2);
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    text-align: center;
    border-bottom: 1px solid var(--site-line);
  }
  &__failed {
    min-height: 100vh;
    padding: calc(24px / var(--kestrel-preview-zoom, 1));
    background: var(--color-surface, #fff);
    color: var(--color-text, #16181d);
    font-family: var(--font-sans, system-ui, sans-serif);
    font-size: calc(16px / var(--kestrel-preview-zoom, 1));
    line-height: 1.5;

    p {
      margin: calc(8px / var(--kestrel-preview-zoom, 1)) 0 0;
    }

    @media (prefers-color-scheme: dark) {
      background: var(--color-surface, #14161b);
      color: var(--color-text, #e8eaef);
    }
  }
  &__empty {
    display: flex;
    flex-direction: column;
    min-height: 100vh;

    h1,
    p {
      margin: var(--space-2) var(--space-6);
    }
  }
}
</style>
