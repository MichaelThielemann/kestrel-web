<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import type { BlockNode, PageSeo } from '#kestrel-admin/types/api'
import { editorFormContextKey } from '../utils/editor-form-context'
import { DIM_MIN, WIDTH_MAX, HEIGHT_MAX } from '../utils/preview-viewport'
import { holdsString } from '../utils/holds-string'
import { boundaryCast } from '#kestrel/cast'
import {
  buildPreviewDocument,
  previewKey,
  previewTabPath,
  publishPreview,
} from '#kestrel-core/app/utils/preview-channel'
import { parsePreviewMessage, selectedMessage, zoomMessage } from '#kestrel-core/app/utils/preview-messages'
import { usePreviewFrame } from '#kestrel-admin/composables/usePreviewFrame'
import { usePreviewImageReload } from '#kestrel-admin/composables/usePreviewImageReload'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { coalesceCalls } from '#kestrel-admin/utils/coalesce-calls'

const props = defineProps<{ content: BlockNode[]; selectedId?: string | null }>()
const emit = defineEmits<{ select: [id: string | null] }>()
const { t } = useT()
const toast = useToast()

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
  return { document, locale: ctx!.locale.value, collection: ctx!.pageFieldsBindings.value.collection }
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
const frame = usePreviewFrame(stage, 1440)
const { presets, width, height, fit, shownWidth, activePreset, scale, scalePct, canvasStyle, viewportStyle } = frame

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
    iframeEl.value?.contentWindow?.postMessage(selectedMessage(props.selectedId ?? null), window.location.origin)
    postZoom()
  }
}

function postZoom() {
  iframeEl.value?.contentWindow?.postMessage(zoomMessage(scale.value), window.location.origin)
}

watch(scale, postZoom)

watch(
  () => props.selectedId,
  (id) => iframeEl.value?.contentWindow?.postMessage(selectedMessage(id ?? null), window.location.origin),
)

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
    <div class="block-preview__bar">
      <p class="block-preview__label">{{ t('preview.label') }}</p>

      <div class="block-preview__tools">
        <KestrelUiTooltip side="bottom">
          <KestrelUiButton
            type="button"
            variant="ghost"
            size="sm"
            icon="rotate-cw"
            :aria-label="t('preview.refresh')"
            @click="reloadPreview"
          />
          <template #content>{{ t('preview.refresh') }}</template>
        </KestrelUiTooltip>
        <span class="block-preview__sep" aria-hidden="true" />

        <template v-if="ctx">
          <KestrelUiTooltip side="bottom">
            <KestrelUiButton
              type="button"
              variant="ghost"
              size="sm"
              icon="external-link"
              :aria-label="t('editor.previewUnsaved')"
              @click="openPreviewTab"
            />
            <template #content>{{ t('editor.previewUnsaved') }}</template>
          </KestrelUiTooltip>
          <span class="block-preview__sep" aria-hidden="true" />
        </template>

        <div class="block-preview__group" role="group" :aria-label="t('preview.deviceLabel')">
          <KestrelUiTooltip side="bottom">
            <KestrelUiButton
              type="button"
              variant="ghost"
              size="sm"
              icon="move-horizontal"
              :aria-label="t('preview.fit')"
              :aria-pressed="fit"
              :class="{ 'block-preview__seg--active': fit }"
              @click="frame.fitToWidth"
            />
            <template #content>{{ t('preview.fit') }} · {{ shownWidth }} × {{ t('preview.auto') }}</template>
          </KestrelUiTooltip>
          <KestrelUiTooltip v-for="p in presets" :key="p.key" side="bottom">
            <KestrelUiButton
              type="button"
              variant="ghost"
              size="sm"
              :icon="p.icon"
              :aria-label="t(p.label)"
              :aria-pressed="activePreset === p.key"
              :class="{ 'block-preview__seg--active': activePreset === p.key }"
              @click="frame.selectPreset(p)"
            />
            <template #content>{{ t(p.label) }} · {{ p.w }} × {{ p.h === 'auto' ? t('preview.auto') : p.h }}</template>
          </KestrelUiTooltip>
        </div>

        <span class="block-preview__sep" aria-hidden="true" />

        <span class="block-preview__pct" aria-hidden="true">{{ scalePct }}%</span>

        <span class="block-preview__sep" aria-hidden="true" />

        <div class="block-preview__dims">

          <KestrelUiNumberInput
            slim
            class="block-preview__dim"
            :model-value="fit || width === 'auto' ? null : width"
            :min="DIM_MIN"
            :max="WIDTH_MAX"
            :placeholder="fit ? String(shownWidth) : width === 'auto' ? t('preview.auto') : undefined"
            :aria-label="t('preview.width')"
            @change="onDimCommit('w', $event)"
          />
          <span class="block-preview__x" aria-hidden="true">×</span>
          <KestrelUiNumberInput
            slim
            class="block-preview__dim"
            :model-value="fit || height === 'auto' ? null : height"
            :min="DIM_MIN"
            :max="HEIGHT_MAX"
            :placeholder="fit || height === 'auto' ? t('preview.auto') : undefined"
            :aria-label="t('preview.height')"
            @change="onDimCommit('h', $event)"
          />
          <span class="block-preview__unit" aria-hidden="true">px</span>
        </div>
      </div>
    </div>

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

    &__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-6);
      flex: 0 0 auto;
      min-height: var(--k-h-panel-head);
      padding: var(--k-space-4) var(--k-space-6) var(--k-space-4) var(--k-space-10);
      border-bottom: var(--k-line) solid var(--k-border);
      background: var(--k-bg-surface);
    }

    &__label {
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text);
      flex: 0 0 auto;
    }

    &__tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-6);
      flex: 1 1 auto;
      min-width: 0;
    }
    &__group {
      display: flex;
      align-items: center;
      gap: var(--k-space-4);
    }

    .ui-button.block-preview__seg--active {
      color: var(--k-accent);
      background: var(--k-accent-tint);
      box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-accent);

      @include mixins.hover {
        color: var(--k-accent);
        background: var(--k-accent-tint-hover);
      }
    }

    &__sep {
      align-self: stretch;
      width: 1px;
      min-height: 1.25rem;
      background: var(--k-border);
    }
    &__pct {
      min-width: 3.5ch;
      text-align: right;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__dims {
      display: flex;
      align-items: center;
      gap: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__dims .ui-number {
      width: 6rem;
      flex: none;
      font-variant-numeric: tabular-nums;
    }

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

      @media (max-width: 1100px) {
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
