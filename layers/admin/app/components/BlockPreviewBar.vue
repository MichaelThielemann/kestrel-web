<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import {
  DIM_MIN,
  HEIGHT_MAX,
  VIEWPORT_MODES,
  WIDTH_MAX,
  clampDim,
  type Dim,
  type ViewportMode,
} from '../utils/preview-viewport'
import { useT } from '#kestrel-admin/composables/useT'
import type { IconName } from '../utils/icons'
import { useNumberReading } from '../composables/useNumberReading'
import type { DisplayText } from '../utils/display-text'
import { formatDimensions } from '../utils/dimensions'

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
  'commit-dim': [target: 'w' | 'h', value: number | null]
}>()

const { t } = useT()

const DEVICE_ICONS: Record<ViewportMode, IconName> = {
  desktop: 'monitor',
  tablet: 'tablet',
  mobile: 'smartphone',
  free: 'move-diagonal',
}

const options = computed(() =>
  VIEWPORT_MODES.map((value) => ({ value, label: t(`preview.device.${value}`), icon: DEVICE_ICONS[value] })),
)
const widthLabel = computed(() => (typeof props.shownWidth === 'number' ? `${props.shownWidth} px` : t('preview.auto')))
const dims = ref<HTMLElement | null>(null)
const readings = { w: useNumberReading(), h: useNumberReading() }
const dimId = useId()
const SIDES = [
  { target: 'w', name: 'preview.width', max: WIDTH_MAX },
  { target: 'h', name: 'preview.height', max: HEIGHT_MAX },
] as const
interface DimLine {
  id: string
  target: 'w' | 'h'
  tone: 'error' | 'info'
  text: DisplayText
}
const dimLines = computed<DimLine[]>(() =>
  props.mode !== 'free'
    ? []
    : SIDES.flatMap<DimLine>(({ target, name }) => {
        const said = readings[target].error.value
        const note = readings[target].note.value
        const id = `${dimId}-${target}`
        if (said)
          return [
            {
              id,
              target,
              tone: 'error' as const,
              text:
                typeof said === 'string' ? `${t(name)}: ${said}` : { ...said, message: `${t(name)}: ${said.message}` },
            },
          ]
        return note ? [{ id, target, tone: 'info' as const, text: `${t(name)}: ${note}` }] : []
      }),
)
const notes = computed(() =>
  dimLines.value
    .flatMap((line) => (line.tone === 'info' && typeof line.text === 'string' ? [line.text] : []))
    .join(' '),
)
const describedBy = (target: 'w' | 'h'): string | undefined => dimLines.value.find((line) => line.target === target)?.id

function commitDim(target: 'w' | 'h', value: number | null): void {
  emit('commit-dim', target, value)
  const max = target === 'w' ? WIDTH_MAX : HEIGHT_MAX
  const taken = value === null ? null : clampDim(value, DIM_MIN, max)
  if (value !== null && taken !== null && taken !== value) readings[target].adjust(value, taken, { min: DIM_MIN, max })
}

async function setWidthByHand(): Promise<void> {
  emit('select-mode', 'free')
  await nextTick()
  const field = dims.value?.querySelector('input')
  field?.focus()
  field?.select()
}

function onMode(next: string | string[] | null | undefined): void {
  const mode = VIEWPORT_MODES.find((value) => value === next)
  if (mode) emit('select-mode', mode)
}
</script>

<template>
  <div class="block-preview-bar">
    <div class="block-preview-bar__row">
      <KestrelUiButtonGroup
        :model-value="mode"
        :options="options"
        :aria-label="t('preview.deviceLabel')"
        @update:model-value="onMode"
      />
      <div v-if="mode === 'free'" ref="dims" class="block-preview-bar__dims">
        <KestrelUiNumberInput
          slim
          class="block-preview-bar__dim"
          :model-value="fit || width === 'auto' ? null : width"
          :min="DIM_MIN"
          :max="WIDTH_MAX"
          :placeholder="fit ? String(shownWidth) : width === 'auto' ? t('preview.auto') : undefined"
          :aria-label="t('preview.width')"
          :aria-describedby="describedBy('w')"
          @reading="readings.w.onReading"
          @commit="commitDim('w', $event)"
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
          :aria-describedby="describedBy('h')"
          @reading="readings.h.onReading"
          @commit="commitDim('h', $event)"
        />
        <span class="block-preview-bar__unit" aria-hidden="true">px</span>
      </div>

      <div class="block-preview-bar__size">
        <KestrelUiTooltip v-if="mode !== 'free'" side="bottom">
          <KestrelUiButton
            type="button"
            variant="quiet"
            size="sm"
            :aria-label="t('preview.setWidthNamed', { size: widthLabel })"
            @click="setWidthByHand"
            >{{ widthLabel }}<KestrelUiIcon name="pencil" :size="14"
          /></KestrelUiButton>
          <template #content>{{ t('preview.setWidth') }}</template>
        </KestrelUiTooltip>
        <span class="block-preview-bar__scale"
          ><span class="block-preview-bar__dot" aria-hidden="true">·</span
          >{{ t('preview.scaleLabel', { scale: scalePct }) }}</span
        >
      </div>

      <div class="block-preview-bar__tools">
        <KestrelUiTooltip side="bottom">
          <KestrelUiButton
            type="button"
            variant="icon"
            size="sm"
            icon="move-horizontal"
            :aria-label="t('preview.fit')"
            :aria-pressed="fit"
            @click="emit('fit')"
          />
          <template #content>{{ t('preview.fit') }} · {{ formatDimensions(shownWidth, t('preview.auto')) }}</template>
        </KestrelUiTooltip>
        <KestrelUiSeparator size="sm" />
        <KestrelUiTooltip side="bottom">
          <KestrelUiButton
            type="button"
            variant="icon"
            size="sm"
            icon="rotate-cw"
            :aria-label="t('preview.refresh')"
            @click="emit('refresh')"
          />
          <template #content>{{ t('preview.refresh') }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="canOpenTab" side="bottom">
          <KestrelUiButton
            type="button"
            variant="icon"
            size="sm"
            icon="external-link"
            :aria-label="t('editor.previewUnsaved')"
            @click="emit('open-tab')"
          />
          <template #content>{{ t('editor.previewUnsaved') }}</template>
        </KestrelUiTooltip>
      </div>
    </div>
    <KestrelUiNoteLine
      v-for="line in dimLines"
      :id="line.id"
      :key="line.id"
      :tone="line.tone"
      size="sm"
      :toned="line.tone === 'error'"
      as="div"
      :role="line.tone === 'error' ? 'alert' : undefined"
      class="block-preview-bar__message"
      ><KestrelUiMessageLines :text="line.text"
    /></KestrelUiNoteLine>
    <KestrelUiLiveStatus :message="notes" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-preview-bar__message {
    margin-block-start: var(--k-space-4);
  }

  .block-preview-bar {
    @include mixins.control-line;
    @include mixins.bar-height;
    flex: 0 0 auto;
    padding-inline: var(--editor-pane-inset, var(--k-space-8)) var(--k-space-6);
    background: var(--k-bg-surface);
    container-type: inline-size;

    &__row {
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr) auto;
      grid-template-areas: 'mode size . tools';
      align-items: center;
      gap: var(--k-space-8);

      @container (max-width: 34.5rem) {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas:
          'mode mode'
          'size tools';
      }

      &:has(> .block-preview-bar__dims) {
        grid-template-columns: max-content minmax(0, max-content) auto minmax(max-content, 1fr);
        grid-template-areas: 'mode dims size tools';

        @container (max-width: 42.25rem) {
          grid-template-columns: max-content auto minmax(max-content, 1fr);
          grid-template-areas:
            'mode mode mode'
            'dims size tools';
        }
        @container (max-width: 23rem) {
          grid-template-columns: minmax(0, 1fr) auto;
          grid-template-areas:
            'mode mode'
            'dims dims'
            'size tools';

          .block-preview-bar__dot {
            display: none;
          }
        }
      }
    }
    &__row > .ui-btngroup {
      grid-area: mode;
      justify-self: start;

      @container (max-width: 38rem) {
        .ui-btngroup__item {
          gap: var(--k-space-4);
          padding-inline: var(--k-space-4) var(--k-space-6);
        }
      }
      @container (max-width: 18.75rem) {
        .ui-btngroup__item {
          padding-inline-start: var(--k-space-6);
        }
        .ui-btngroup__item svg {
          display: none;
        }
      }
    }

    &__size {
      grid-area: size;
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
      color: var(--k-text-muted);
      white-space: nowrap;
    }
    &__dot {
      margin-inline-end: var(--k-space-12);
    }
    &__dims {
      grid-area: dims;
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-muted);

      .ui-number {
        width: 9ch;
        min-width: 7ch;
        flex: 0 1 auto;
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
