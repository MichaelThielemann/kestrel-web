<script setup lang="ts">
import type { PageSeo } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import {
  buildPreviewDocument,
  previewKey,
  previewStorageKey,
  previewTabPath,
  publishPreview,
} from '#kestrel-core/app/utils/preview-channel'
import { usePreviewBlockNames } from '#kestrel-admin/composables/usePreviewBlockNames'
import { asBlocks } from '../utils/revision-normalize'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  revisionId: string
  documentId: string
  collection: string
  locale: string
  blocksField: string
  fieldKeys: readonly string[]
  snapshot: Record<string, unknown> | null
}>()
const { t } = useT()
const blockNamesOf = usePreviewBlockNames()

const key = computed(() => `${previewKey(props.documentId)}~${props.revisionId}`)
const ready = ref(false)
const loaded = ref(false)

function publish(): void {
  if (!import.meta.client) return
  const values = props.snapshot
  if (!values) return
  const document = buildPreviewDocument(
    {
      id: props.documentId,
      slug: boundaryCast<string | null>(values.slug, 'json') ?? null,
      title: boundaryCast<string | null>(values.title, 'json') ?? null,
      body: asBlocks(values[props.blocksField]),
      seo: boundaryCast<PageSeo | null>(values.seo, 'json') ?? null,
      layout: boundaryCast<string | null>(values.layout, 'json') ?? null,
    },
    [...props.fieldKeys],
    values,
  )
  publishPreview(key.value, {
    document,
    locale: props.locale,
    collection: props.collection,
    readOnly: true,
    blockNames: blockNamesOf(document.body ?? []),
  })
  ready.value = true
}

const frame = ref<HTMLIFrameElement | null>(null)
let frameDocument: Document | null = null

function insideLink(target: EventTarget | null): boolean {
  const element = boundaryCast<Partial<Element> | null>(target, 'host')
  return typeof element?.closest === 'function' && element.closest('a[href]') !== null
}

function stopNavigation(event: Event): void {
  if (event.type === 'submit' || insideLink(event.target)) {
    event.preventDefault()
    event.stopPropagation()
  }
}

function detachFrame(): void {
  frameDocument?.removeEventListener('click', stopNavigation, true)
  frameDocument?.removeEventListener('submit', stopNavigation, true)
  frameDocument = null
}

function onLoad(): void {
  loaded.value = true
  detachFrame()
  frameDocument = frame.value?.contentDocument ?? null
  frameDocument?.addEventListener('click', stopNavigation, true)
  frameDocument?.addEventListener('submit', stopNavigation, true)
}

const stopWatch = watch(
  () => [key.value, props.snapshot] as const,
  () => {
    loaded.value = false
    publish()
  },
  { immediate: true },
)

onUnmounted(() => {
  stopWatch()
  detachFrame()
  if (import.meta.client) window.sessionStorage.removeItem(previewStorageKey(key.value))
})
</script>

<template>
  <div class="history-preview">
    <p v-if="!snapshot" class="history-preview__muted">{{ t('revisions.previewUnavailable') }}</p>
    <template v-else>
      <p class="history-preview__muted">{{ t('revisions.previewNote') }}</p>
      <div class="history-preview__stage" :aria-busy="!loaded">
        <KestrelUiLoadingText v-if="!loaded" class="history-preview__loading">{{
          t('revisions.previewLoading')
        }}</KestrelUiLoadingText>
        <iframe
          v-if="ready"
          :key="key"
          ref="frame"
          class="history-preview__frame"
          :src="`${previewTabPath(key)}?embed=1`"
          :title="t('revisions.previewFrameTitle')"
          sandbox="allow-same-origin allow-scripts"
          @load="onLoad"
        />
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.history-preview {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  flex: 1 1 auto;
  min-height: 0;
}
.history-preview__muted {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.history-preview__stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 60vh;
  box-shadow: 0 0 0 1px var(--k-border);
  background: var(--k-preview-bg);
}
.history-preview__loading {
  position: absolute;
  z-index: 1;
  inset: 0;
  background: var(--k-bg-surface);
  justify-content: center;
}
.history-preview__frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--k-preview-bg);
}
</style>
