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
import { usePreviewFrames } from '#kestrel-admin/composables/usePreviewFrames'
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
const viewport = ref<HTMLElement | null>(null)
const { frames, shownId, busy, reload, reveal, loaded } = usePreviewFrames(iframeSrc)
const frameElements = (): HTMLIFrameElement[] => [...(viewport.value?.querySelectorAll('iframe') ?? [])]
const frame = usePreviewFrame(stage, 1280)
const { width, height, fit, mode, shownWidth, scale, scalePct, canvasStyle, viewportStyle } = frame

function onDimCommit(target: 'w' | 'h', e: Event) {
  if (e.target instanceof HTMLInputElement) frame.commitDim(target, e.target)
}

function reloadPreview() {
  publishNow()
  reload()
}

usePreviewImageReload((id) => ctx !== null && holdsString(buildPreviewSnapshot().document, id), reloadPreview)

function onWindowMessage(event: MessageEvent) {
  const sender = frameElements().find(frame => frame.contentWindow === event.source)
  if (!sender) return
  const message = parsePreviewMessage(event, window.location.origin)
  if (!message) return
  if (message.type === 'kestrel-preview:select') emit('select', message.id)
  else if (message.type === 'kestrel-preview:ready') {
    postSelected()
    postZoom()
    reveal(Number(sender.dataset.frame))
  }
}

function postZoom() {
  for (const frame of frameElements()) frame.contentWindow?.postMessage(zoomMessage(scale.value), window.location.origin)
}

watch(scale, postZoom)

function postSelected(): void {
  for (const frame of frameElements()) frame.contentWindow?.postMessage(selectedMessage(props.selectedId ?? null, props.selectedLabel), window.location.origin)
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
      <div ref="viewport" class="block-preview__viewport" :class="{ 'block-preview__viewport--shown': shownId }" :style="viewportStyle" :aria-busy="busy">
        <iframe
          v-for="item in frames"
          :key="item.id"
          :data-frame="item.id"
          class="block-preview__canvas"
          :class="{ 'block-preview__canvas--loading': item.id !== shownId }"
          :src="item.src"
          :style="[canvasStyle, item.id === shownId ? null : { visibility: 'hidden' }]"
          :title="t('preview.frameTitle')"
          @load="loaded(item.id)"
        />
        <div v-if="busy" class="block-preview__loading">
          <KestrelUiLoadingText silent class="block-preview__loading-sign">{{ t('preview.loading') }}</KestrelUiLoadingText>
        </div>
      </div>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

@keyframes block-preview-loading {
  from {
    opacity: 0;
  }
}

#{$root} {
  .block-preview {
    --block-preview-loading-delay: 400ms;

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

      @media (max-width: 999px) {
        height: 70vh;
      }
    }

    &__viewport {
      position: relative;
      flex: 0 0 auto;
      box-shadow: 0 0 0 1px var(--k-border);
      background: var(--k-bg-canvas);
      overflow: hidden;

      &--shown { background: var(--k-preview-bg); }
    }
    &__loading {
      position: absolute;
      inset-block-start: var(--k-space-12);
      inset-inline: 0;
      z-index: 1;
      display: flex;
      justify-content: center;
      pointer-events: none;
      animation: block-preview-loading 0s var(--block-preview-loading-delay) both;
    }

    .block-preview__loading-sign {
      padding: var(--k-space-6) var(--k-space-10);
      border: var(--k-line) solid var(--k-border-strong);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);
      box-shadow: var(--k-shadow-popover);
    }

    &__canvas {
      display: block;
      border: 0;
      background: var(--k-preview-bg);

      &--loading {
        position: absolute;
        inset-block-start: 0;
        inset-inline-start: 0;
      }
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .block-preview__viewport--shown {
      transition: width var(--k-duration) var(--k-ease), height var(--k-duration) var(--k-ease);

      .block-preview__canvas { transition: transform var(--k-duration) var(--k-ease); }
    }
  }
}
</style>
