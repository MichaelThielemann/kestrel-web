<script setup lang="ts">
import { computed } from 'vue'
import { DIM_MIN, HEIGHT_MAX, VIEWPORT_MODES, WIDTH_MAX, type Dim, type ViewportMode } from '../utils/preview-viewport'
import { useT } from '#kestrel-admin/composables/useT'
import type { IconName } from '../utils/icons'

const props = defineProps<{
  mode: ViewportMode | null
  fit: boolean
  width: Dim
  height: Dim
  shownWidth: Dim
  scalePct: number
  canOpenTab: boolean
}>()
const emit = defineEmits<{
  'select-mode': [mode: ViewportMode]
  fit: []
  refresh: []
  'open-tab': []
  'commit-dim': [target: 'w' | 'h', event: Event]
}>()

const { t } = useT()

const DEVICE_ICONS: Record<ViewportMode, IconName> = { desktop: 'monitor', tablet: 'tablet', mobile: 'smartphone', free: 'move-diagonal' }

const options = computed(() => VIEWPORT_MODES.map((value) => ({ value, label: t(`preview.device.${value}`), icon: DEVICE_ICONS[value] })))
const sizeLabel = computed(() => props.mode === 'free' ? t('preview.scaleLabel', { scale: props.scalePct }) : t('preview.sizeLabel', { size: typeof props.shownWidth === 'number' ? `${props.shownWidth} px` : t('preview.auto'), scale: props.scalePct }))

function onMode(next: string | string[] | null | undefined): void {
  const mode = VIEWPORT_MODES.find((value) => value === next)
  if (mode) emit('select-mode', mode)
}
</script>

<template>
  <div class="block-preview-bar">
    <div class="block-preview-bar__row">
    <KestrelUiButtonGroup :model-value="mode" :options="options" :aria-label="t('preview.deviceLabel')" @update:model-value="onMode" />
    <p class="block-preview-bar__size">{{ sizeLabel }}</p>

    <div v-if="mode === 'free'" class="block-preview-bar__dims">
      <KestrelUiNumberInput
        slim
        class="block-preview-bar__dim"
        :model-value="fit || width === 'auto' ? null : width"
        :min="DIM_MIN"
        :max="WIDTH_MAX"
        :placeholder="fit ? String(shownWidth) : width === 'auto' ? t('preview.auto') : undefined"
        :aria-label="t('preview.width')"
        @change="emit('commit-dim', 'w', $event)"
      />
      <span class="block-preview-bar__x" aria-hidden="true">×</span>
      <KestrelUiNumberInput
        slim
        class="block-preview-bar__dim"
        :model-value="fit || height === 'auto' ? null : height"
        :min="DIM_MIN"
        :max="HEIGHT_MAX"
        :placeholder="fit || height === 'auto' ? t('preview.auto') : undefined"
        :aria-label="t('preview.height')"
        @change="emit('commit-dim', 'h', $event)"
      />
      <span class="block-preview-bar__unit" aria-hidden="true">px</span>
    </div>

    <div class="block-preview-bar__tools">
      <KestrelUiTooltip side="bottom">
        <KestrelUiButton type="button" variant="icon" size="sm" icon="move-horizontal" :aria-label="t('preview.fit')" :aria-pressed="fit" @click="emit('fit')" />
        <template #content>{{ t('preview.fit') }} · {{ shownWidth }} × {{ t('preview.auto') }}</template>
      </KestrelUiTooltip>
      <KestrelUiSeparator size="sm" />
      <KestrelUiTooltip side="bottom">
        <KestrelUiButton type="button" variant="icon" size="sm" icon="rotate-cw" :aria-label="t('preview.refresh')" @click="emit('refresh')" />
        <template #content>{{ t('preview.refresh') }}</template>
      </KestrelUiTooltip>
      <KestrelUiTooltip v-if="canOpenTab" side="bottom">
        <KestrelUiButton type="button" variant="icon" size="sm" icon="external-link" :aria-label="t('editor.previewUnsaved')" @click="emit('open-tab')" />
        <template #content>{{ t('editor.previewUnsaved') }}</template>
      </KestrelUiTooltip>
    </div>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-preview-bar {
    flex: 0 0 auto;
    min-height: var(--k-h-panel-head);
    padding: var(--k-space-4) var(--k-space-6) var(--k-space-4) var(--k-space-10);
    border-bottom: var(--k-line) solid var(--k-border);
    background: var(--k-bg-surface);
    container-type: inline-size;

    &__row {
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr) auto;
      grid-template-areas: 'mode size dims tools';
      align-items: center;
      gap: var(--k-space-6) var(--k-space-8);

      @container (max-width: 34rem) {
        grid-template-areas:
          'mode size . tools'
          'dims dims dims dims';
      }
      @container (max-width: 30rem) {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas:
          'mode mode'
          'size tools'
          'dims dims';
      }
    }
    &__row > .ui-btngroup {
      grid-area: mode;
      justify-self: start;

      @container (max-width: 35rem) {
        .ui-btngroup__item {
          gap: var(--k-space-4);
          padding-inline: var(--k-space-4);
        }
      }
      @container (max-width: 18rem) {
        .ui-btngroup__item svg {
          display: none;
        }
      }
    }

    &__size {
      grid-area: size;
      margin: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
      color: var(--k-text-muted);
      white-space: nowrap;
    }
    &__dims {
      grid-area: dims;
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);

      .ui-number {
        width: 9ch;
        flex: none;
        font-variant-numeric: tabular-nums;
      }
    }
    &__tools {
      grid-area: tools;
      justify-self: end;
      display: flex;
      align-items: center;
      --ui-bar-gap: var(--k-space-2);
      gap: var(--ui-bar-gap);
    }
  }
}
</style>
