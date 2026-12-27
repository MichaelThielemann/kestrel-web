<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { UploadItem } from '../composables/useMediaUpload'
import { uploadName } from '../utils/upload-names'
import { uploadStateView, uploadVariantPhase } from '../utils/upload-state'
import { messageOf } from '../utils/display-text'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { errorIdOf } from '#kestrel-admin/utils/api-failure'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  item: UploadItem
  preview?: string
  chipState?: 'pending' | 'failed'
  chipStalled?: boolean
  chipDone?: number
  chipTotal?: number
  processing?: boolean
  retryable?: boolean
}>()
const emit = defineEmits<{ dismiss: [id: string]; retry: [id: string] }>()
const { t } = useT()

const name = computed(() => uploadName(props.item))
const ready = computed(() => props.item.status === 'done')
const skipped = computed(() => props.item.status === 'skipped')
const failed = computed(
  () => props.item.status === 'failed' || props.item.status === 'cancelled' || props.item.status === 'skipped',
)
const fallbackIcon = computed(() => (props.item.file.type.startsWith('image/') ? 'image' : 'file-text'))
const progressValue = computed(() => {
  if (props.item.status === 'queued' || props.item.status === 'postponed') return 0
  if (props.item.status === 'uploading') return props.item.totalKnown ? props.item.progress : undefined
  return undefined
})
const { has } = useFeatures()
const state = computed(() =>
  uploadStateView(props.item, t, { phase: uploadVariantPhase(props.item, { images: has('images') }) }),
)
const fullMessage = computed(() => (state.value.message === undefined ? null : messageOf(state.value.message) || null))
const progressText = computed(() => state.value.status.text)
const progressValueText = computed(() => state.value.progress?.valueText ?? progressText.value)
const errorId = computed(() => (props.item.status === 'failed' ? errorIdOf(props.item) : undefined))
const root = ref<HTMLElement | null>(null)

function retry() {
  emit('retry', props.item.id)
  void nextTick(() => root.value?.focus())
}
</script>

<template>
  <div ref="root" class="media-upload-tile" tabindex="-1" :data-upload-id="item.id" :aria-busy="!ready && !failed">
    <div
      v-if="skipped"
      class="media-upload-tile__failed media-upload-tile__refused"
      :class="state.tone === 'warning' ? 'media-upload-tile__failed--warning' : 'media-upload-tile__failed--muted'"
    >
      <KestrelUiTooltip touch :disabled="!fullMessage">
        <span class="media-upload-tile__badge media-upload-tile__badge--text" :tabindex="fullMessage ? 0 : undefined">
          <KestrelUiIcon :name="state.status.icon ?? 'minus'" :size="20" aria-hidden="true" />
          <span class="media-upload-tile__clamp">{{ item.shortMessage ?? fullMessage ?? state.status.text }}</span>
        </span>
        <template #content><KestrelUiMessageLines :text="state.message ?? ''" :copy-id="false" /></template>
      </KestrelUiTooltip>
      <p class="media-upload-tile__name"><KestrelMediaUploadName :name="name" /></p>
      <KestrelUiDismissButton
        class="media-upload-tile__dismiss"
        :label="t('media.upload.dismiss', { name })"
        @dismiss="emit('dismiss', item.id)"
      />
    </div>
    <div
      v-else-if="failed"
      class="media-upload-tile__failed"
      :class="{ 'media-upload-tile__failed--muted': state.tone === 'muted' }"
    >
      <span class="media-upload-tile__thumb-wrap">
        <span class="media-upload-tile__badge" aria-hidden="true"
          ><KestrelUiIcon :name="state.status.icon ?? 'circle-x'" :size="24"
        /></span>
      </span>
      <p class="media-upload-tile__name"><KestrelMediaUploadName :name="name" /></p>
      <div class="media-upload-tile__message">
        <KestrelUiMessageLines
          :text="item.shortMessage ?? state.message ?? state.status.text"
          :copy-id="false"
          :subject="name"
        />
      </div>
      <div class="media-upload-tile__actions">
        <KestrelErrorIdCopy v-if="errorId" :id="errorId" variant="ghost" size="sm" />
        <KestrelUiTooltip v-if="retryable">
          <KestrelUiButton
            variant="ghost"
            size="sm"
            icon="rotate-cw"
            :aria-label="t('media.upload.retryName', { name })"
            @click="retry"
          />
          <template #content>{{ t('common.retry') }}</template>
        </KestrelUiTooltip>
        <KestrelUiDismissButton :label="t('media.upload.dismiss', { name })" @dismiss="emit('dismiss', item.id)" />
      </div>
    </div>
    <template v-else>
      <span class="media-upload-tile__thumb-wrap">
        <img v-if="preview" :src="preview" alt="" aria-hidden="true" class="media-upload-tile__thumb" />
        <span v-else class="media-upload-tile__badge" aria-hidden="true"
          ><KestrelUiIcon :name="fallbackIcon" :size="32"
        /></span>
        <span v-if="ready && processing" class="media-upload-tile__processing">{{ t('media.tile.processing') }}</span>
        <KestrelMediaVariantChip
          v-else-if="ready && chipState"
          class="media-upload-tile__chip"
          :state="chipState"
          :stalled="chipStalled"
          :done="chipDone"
          :total="chipTotal"
        />
      </span>
      <KestrelUiProgress
        v-if="!ready"
        :value="progressValue"
        :label="t('media.upload.progressLabel', { name })"
        :value-text="progressValueText"
      />
      <span class="media-upload-tile__name"><KestrelMediaUploadName :name="name" /></span>
      <span v-if="!ready" class="media-upload-tile__status" aria-hidden="true"
        ><KestrelUiMark v-if="state.status.busy" :size="16" busy /> {{ progressText }}</span
      >
      <span v-if="item.retry" class="media-upload-tile__message media-upload-tile__repeat">{{
        t('upload.busy.tile')
      }}</span>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .media-upload-tile {
    @include mixins.focus-ring;

    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    width: 100%;
    background: var(--k-bg-surface);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6);
    position: relative;
  }

  .media-upload-tile__thumb-wrap {
    position: relative;
    width: 100%;
  }

  .media-upload-tile__thumb {
    aspect-ratio: 1;
    width: 100%;
    object-fit: cover;
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-canvas);
    display: block;
  }

  .media-upload-tile__badge {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    width: 100%;
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-canvas);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    text-align: center;
    padding: var(--k-space-6);
  }

  .media-upload-tile__refused {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    color: var(--k-text-secondary);
    text-align: center;
  }

  .media-upload-tile__badge--text {
    flex-direction: column;
    gap: var(--k-space-4);
    align-content: center;
    justify-items: center;
    display: flex;
    justify-content: center;
    overflow: hidden;
  }

  .media-upload-tile__clamp {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .media-upload-tile__dismiss {
    position: absolute;
    inset-block-start: var(--k-space-4);
    inset-inline-end: var(--k-space-4);
  }

  .media-upload-tile__chip {
    position: absolute;
    inset-inline: var(--k-space-4);
    bottom: var(--k-space-4);
  }

  .media-upload-tile__processing {
    position: absolute;
    inset-inline: var(--k-space-4);
    bottom: var(--k-space-4);
    padding: 2px var(--k-space-4);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--k-on-accent);
    background: var(--k-overlay);
    border-radius: var(--k-radius-sm);
  }

  .media-upload-tile__name {
    max-width: 100%;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    overflow-wrap: anywhere;
  }

  .media-upload-tile__failed {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--k-space-4);
    color: var(--k-text);
    text-align: center;
  }

  .media-upload-tile__failed .media-upload-tile__badge .ui-icon {
    color: var(--k-danger-text);
  }

  .media-upload-tile__failed--muted {
    color: var(--k-text-secondary);

    .media-upload-tile__badge .ui-icon {
      color: inherit;
    }
  }

  .media-upload-tile__failed--warning .media-upload-tile__badge .ui-icon {
    color: var(--k-warning-icon);
  }

  .media-upload-tile__message {
    max-width: 100%;
    min-width: 0;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    overflow-wrap: anywhere;
  }

  .media-upload-tile__message .ui-message-lines__part--id {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .media-upload-tile__status {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    margin-top: calc(var(--k-space-4) * -1);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);
    font-variant-numeric: tabular-nums;

    .ui-mark {
      color: var(--k-accent);
    }
  }

  .media-upload-tile__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--k-space-4);
  }
}
</style>
