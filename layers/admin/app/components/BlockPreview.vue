<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import type { BlockNode, PageSeo } from '#kestrel-admin/types/api'
import { editorFormContextKey } from '../utils/editor-form-context'
import { holdsString } from '../utils/holds-string'
import { boundaryCast } from '#kestrel/cast'
import {
  buildPreviewDocument,
  previewKey,
  previewTabPath,
  publishPreview,
} from '#kestrel-core/app/utils/preview-channel'
import { parsePreviewMessage, selectedMessage, zoomMessage } from '#kestrel-core/app/utils/preview-messages'
import { usePreviewBlockNames } from '#kestrel-admin/composables/usePreviewBlockNames'
import { usePreviewFrame } from '#kestrel-admin/composables/usePreviewFrame'
import { usePreviewImageReload } from '#kestrel-admin/composables/usePreviewImageReload'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { coalesceCalls } from '#kestrel-admin/utils/coalesce-calls'

const props = defineProps<{ content: BlockNode[]; selectedId?: string | null; selectedLabel?: string }>()
const emit = defineEmits<{ select: [id: string | null] }>()
const { t } = useT()
const toast = useToast()

const blockNamesOf = usePreviewBlockNames()
const ctx = inject(editorFormContextKey, null)

const previewKeyValue = computed(() => previewKey(ctx?.pageFieldsBindings.value.id))
const iframeSrc = computed(() => (ctx ? `${previewTabPath(previewKeyValue.value)}?embed=1` : ''))

function buildPreviewSnapshot(): PreviewSnapshot {
  const values = ctx!.values
  const document = buildPreviewDocument(
    {
      id: ctx!.pageFieldsBindings.value.id,
      slug: boundaryCast<string | null>(values.slug, 'json') ?? null,
      title: boundaryCast<string | null>(values.title, 'json') ?? null,
      body: props.content,
      seo: boundaryCast<PageSeo | null>(values.seo, 'json') ?? null,
      layout: boundaryCast<string | null>(values.layout, 'json') ?? null,
    },
    Object.keys(ctx!.pageFieldsBindings.value.fields),
    values,
  )
  return { document, locale: ctx!.locale.value, collection: ctx!.pageFieldsBindings.value.collection, blockNames: blockNamesOf(props.content) }
}

function publishSnapshot(): void {
  if (!ctx) return
  publishPreview(previewKeyValue.value, buildPreviewSnapshot())
}

function openPreviewTab() {
  if (!ctx) return
  publishNow()
  const win = window.open(previewTabPath(previewKeyValue.value), '_blank')
  if (!win) toast.error(t('editor.previewFailed'))
}

const PREVIEW_PUBLISH_WAIT_MS = 300
const PREVIEW_PUBLISH_MAX_WAIT_MS = 1000
const publisher = coalesceCalls(publishSnapshot, { waitMs: PREVIEW_PUBLISH_WAIT_MS, maxWaitMs: PREVIEW_PUBLISH_MAX_WAIT_MS })
function publishNow(): void {
  publisher.cancel()
  publishSnapshot()
}
watch(() => ctx?.valuesRevision.value, () => { if (ctx) publisher.request() })

const stage = ref<HTMLElement | null>(null)
const iframeEl = ref<HTMLIFrameElement | null>(null)
const frame = usePreviewFrame(stage, 1280)
const { width, height, fit, mode, shownWidth, scale, scalePct, canvasStyle, viewportStyle } = frame

function onDimCommit(target: 'w' | 'h', e: Event) {
  if (e.target instanceof HTMLInputElement) frame.commitDim(target, e.target)
}

function reloadPreview() {
  publishNow()
  const iframe = iframeEl.value
  if (!iframe) return
  const target = iframeSrc.value
  iframe.src = ''
  iframe.src = target
}

usePreviewImageReload((id) => ctx !== null && holdsString(buildPreviewSnapshot().document, id), reloadPreview)

function onWindowMessage(event: MessageEvent) {
  if (event.source !== iframeEl.value?.contentWindow) return
  const message = parsePreviewMessage(event, window.location.origin)
  if (!message) return
  if (message.type === 'kestrel-preview:select') emit('select', message.id)
  else if (message.type === 'kestrel-preview:ready') {
    postSelected()
    postZoom()
  }
}

function postZoom() {
  iframeEl.value?.contentWindow?.postMessage(zoomMessage(scale.value), window.location.origin)
}

watch(scale, postZoom)

function postSelected(): void {
  iframeEl.value?.contentWindow?.postMessage(selectedMessage(props.selectedId ?? null, props.selectedLabel), window.location.origin)
}

watch(() => [props.selectedId, props.selectedLabel], postSelected)

onMounted(() => {
  publishSnapshot()
  window.addEventListener('message', onWindowMessage)
})
onUnmounted(() => {
  window.removeEventListener('message', onWindowMessage)
  publisher.flush()
})
</script>

<template>
  <section class="block-preview" :aria-label="t('preview.ariaLabel')">
    <KestrelBlockPreviewBar
      :mode="mode"
      :fit="fit"
      :width="width"
      :height="height"
      :shown-width="shownWidth"
      :scale-pct="scalePct"
      :can-open-tab="!!ctx"
      @select-mode="frame.selectMode"
      @fit="frame.fitToWidth"
      @refresh="reloadPreview"
      @open-tab="openPreviewTab"
      @commit-dim="onDimCommit"
    />

    <div ref="stage" class="block-preview__stage">
      <div class="block-preview__viewport" :style="viewportStyle">
        <iframe
          v-if="iframeSrc"
          ref="iframeEl"
          class="block-preview__canvas"
          :src="iframeSrc"
          :style="canvasStyle"
          :title="t('preview.frameTitle')"
        />
      </div>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-preview {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;

    &__stage {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      background: var(--k-bg-canvas);
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-gutter: stable;

      @media (max-width: 999px) {
        height: 70vh;
      }
    }

    &__viewport {
      flex: 0 0 auto;
      box-shadow: 0 0 0 1px var(--k-border);
      background: var(--k-preview-bg);
      overflow: hidden;
      transition: width var(--k-duration) var(--k-ease), height var(--k-duration) var(--k-ease);
    }
    &__canvas {
      display: block;
      border: 0;
      background: var(--k-preview-bg);
      transition: transform var(--k-duration) var(--k-ease);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .block-preview__viewport,
    .block-preview__canvas {
      transition: none;
    }
  }
}
</style>
