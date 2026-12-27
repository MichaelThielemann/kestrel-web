<script setup lang="ts">
import { computed, nextTick, ref, watch, useTemplateRef } from 'vue'
import { elementOf } from '../utils/element-of'
import type { UploadItem } from '../composables/useMediaUpload'
import type { VariantWatchEntry } from '../composables/useVariantWatch'
import type { UploadSummary } from '../utils/upload-queue'
import { uploadRunView, uploadVariantPhase } from '../utils/upload-state'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  items: readonly UploadItem[]
  summary: UploadSummary
  canRetry: (item: UploadItem) => boolean
  previewFor?: (id: string) => string | undefined
  variantResults?: ReadonlyMap<string, VariantWatchEntry>
  stalledIds?: ReadonlySet<string>
  announcement?: string
}>()
const emit = defineEmits<{ retry: [id: string]; retryFailed: []; cancel: []; close: [] }>()
const { t } = useT()
const { has } = useFeatures()

const phases = computed(
  () =>
    new Map(
      props.items.map((item) => {
        const id = item.result?.id
        const source = id ? (props.variantResults?.get(id) ?? item.result) : undefined
        return [
          item.id,
          uploadVariantPhase(item, {
            images: has('images'),
            source,
            stalled: id ? props.stalledIds?.has(id) === true : false,
          }),
        ]
      }),
    ),
)
const run = computed(() => uploadRunView(props.summary, t, props.items, [...phases.value.values()]))
const countText = computed(() => run.value.countText)

const retryableFailed = computed(() => props.items.some((item) => item.status === 'failed' && props.canRetry(item)))
const actions = ref<HTMLElement | null>(null)
const listRows = useTemplateRef<{ $el: unknown }>('listRows')
const list = computed(() => elementOf(listRows.value))

function retryRow(id: string) {
  emit('retry', id)
  void nextTick(() => {
    const rows = list.value?.querySelectorAll<HTMLElement>(':scope > li') ?? []
    Array.from(rows)
      .find((row) => row.dataset.uploadId === id)
      ?.focus()
  })
}
let keepFocus = false

function refocus() {
  if (!keepFocus || !import.meta.client) return
  const active = document.activeElement
  if (actions.value?.contains(active)) return
  if (active && active !== document.body) {
    keepFocus = false
    return
  }
  actions.value?.querySelector<HTMLElement>('button')?.focus()
}

function act(name: 'retryFailed' | 'cancel') {
  keepFocus = true
  if (name === 'retryFailed') emit('retryFailed')
  else emit('cancel')
  void nextTick(refocus)
}

const endAction = computed(() =>
  props.summary.finished
    ? { text: t('common.close'), label: t('media.upload.closePanel'), run: () => emit('close') }
    : { text: t('common.cancel'), label: t('media.upload.cancelAll'), run: () => act('cancel') },
)

watch(
  () => props.summary.finished,
  () => {
    void nextTick(refocus)
  },
)

const sessionExpired = computed(() =>
  props.items.some((item) => item.status === 'failed' && item.code === 'UNAUTHENTICATED'),
)
</script>

<template>
  <section class="media-upload-panel" :aria-label="t('media.upload.panelLabel')">
    <header class="media-upload-panel__head">
      <div class="media-upload-panel__summary">
        <p class="media-upload-panel__count">
          <span
            class="media-upload-panel__status"
            :class="run.status.tone ? `media-upload-panel__status--${run.status.tone}` : undefined"
          >
            <KestrelUiMark v-if="run.status.busy" :size="16" busy />
            <KestrelUiIcon v-else-if="run.status.icon" :name="run.status.icon" :size="16" />
            {{ run.status.text }}
          </span>
          <span v-if="run.trail">{{ run.trail }}</span>
        </p>
        <p v-if="run.detail" class="media-upload-panel__detail">{{ run.detail }}</p>
      </div>
      <div class="media-upload-panel__live" aria-live="polite" aria-atomic="false">
        <span>{{ run.liveText }}</span>
        <span>{{ announcement }}</span>
      </div>
      <div ref="actions" class="media-upload-panel__actions">
        <KestrelUiButton
          v-if="retryableFailed"
          size="sm"
          variant="secondary"
          icon="rotate-cw"
          @click="act('retryFailed')"
          >{{ t('media.upload.retryFailed') }}</KestrelUiButton
        >
        <KestrelUiButton size="sm" variant="secondary" :aria-label="endAction.label" @click="endAction.run">{{
          endAction.text
        }}</KestrelUiButton>
      </div>
      <KestrelUiProgress
        class="media-upload-panel__overall"
        :value="run.bar.value"
        :label="t('media.upload.overall')"
        :value-text="countText"
        :tone="run.bar.tone"
      />
      <KestrelSessionExpiredNotice v-if="sessionExpired" class="media-upload-panel__alert" />
    </header>
    <KestrelUiRowList
      ref="listRows"
      class="media-upload-panel__list"
      tabindex="0"
      :aria-label="t('media.upload.panelLabel')"
    >
      <li v-for="item in items" :key="item.id" :data-upload-id="item.id" tabindex="-1">
        <KestrelMediaUploadRow
          :item="item"
          :preview="previewFor?.(item.id)"
          :retryable="canRetry(item)"
          :variants="phases.get(item.id)"
          @retry="retryRow"
        />
      </li>
    </KestrelUiRowList>
  </section>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-upload-panel {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  overflow: hidden;
}

.media-upload-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6) var(--k-space-8);
  padding: var(--k-space-8) var(--k-space-10);
  border-bottom: 1px solid var(--k-border);
}

.media-upload-panel__summary {
  flex: 1 1 14rem;
  min-width: 0;
}

.media-upload-panel__count {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6);
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
}

.media-upload-panel__status {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-4);
}

.media-upload-panel__status .ui-mark {
  color: var(--k-accent);
}

.media-upload-panel__status--success .ui-icon {
  color: var(--k-success-text);
}

.media-upload-panel__status--warning .ui-icon {
  color: var(--k-warning-text);
}

.media-upload-panel__status--danger .ui-icon {
  color: var(--k-danger-text);
}

.media-upload-panel__status--muted .ui-icon {
  color: var(--k-text-secondary);
}

.media-upload-panel__live {
  @include mixins.sr-only;
}

.media-upload-panel__detail {
  margin: var(--k-space-4) 0 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
}

.media-upload-panel__actions {
  display: flex;
  flex: 0 1 auto;
  margin-inline-start: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--k-space-6);
}

.media-upload-panel__overall,
.media-upload-panel__alert {
  flex-basis: 100%;
}

.media-upload-panel__list {
  padding-inline: var(--k-space-10);
  max-height: min(16rem, 30vh);
  overflow-y: auto;

  @include mixins.focus-ring;

  > li {
    @include mixins.focus-ring;
  }
}
</style>
