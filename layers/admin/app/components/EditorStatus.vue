<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import DeliveryRetry from './DeliveryRetry.vue'
import EditorStatusDetail from './EditorStatusDetail.vue'
import { useDeliveryLamp, type DeliveryLampSource } from '../composables/useDeliveryLamp'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { savedWhenText } from '../utils/saved-when'
import type { FormAbsence } from '../utils/save-button-state'

const props = defineProps<DeliveryLampSource & {
  dirty: boolean
  saving?: boolean

  behind?: boolean

  stateWord?: string

  publicUrl?: string

  absent?: FormAbsence

  neverSaved?: boolean

  copy?: 'pending' | 'unsaved'
  copySlot?: boolean
  copyInfo?: string

  hideOpen?: boolean

  hideLiveWord?: boolean

  hideLiveBadge?: boolean
}>()
const emit = defineEmits<{ showBlock: [id: string]; retried: [] }>()
const { t } = useT()
const { lang, formatDate } = useAdminFormat()

const CLOCK_TICK_MS = 30_000

const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  clock = setInterval(() => { now.value = Date.now() }, CLOCK_TICK_MS)
})
onUnmounted(() => {
  if (clock !== null) clearInterval(clock)
  clock = null
})

const { live, lamp, icon, unwordedIcon, online, failed } = useDeliveryLamp(() => props)

const published = computed(() => props.workflow !== undefined && props.status === props.workflow.live)
const pill = computed<{ word: string; detail: string } | null>(() => {
  const workflow = props.workflow
  if (!workflow) return null
  if (props.status === workflow.draft) return { word: t('editorStatus.word.draft'), detail: t('editorStatus.detail.draft') }
  if (workflow.done !== undefined && props.status === workflow.done) return { word: t('editorStatus.word.finished'), detail: t('editorStatus.detail.finished') }
  if (published.value) return { word: t('editorStatus.word.published'), detail: t('editorStatus.detail.published') }
  return props.stateWord === undefined ? null : { word: props.stateWord, detail: t('editorStatus.detail.state') }
})

const state = computed(() => {
  if (props.saving) return 'saving'
  if (props.absent === 'gone') return 'gone'
  if (props.dirty || props.absent === 'new') return 'unsaved'
  return props.behind ? 'behind' : 'rest'
})

const detail = computed(() => {
  if (props.saving) return t('editorStatus.detail.saving')
  if (props.absent === 'gone') return t('editorStatus.detail.gone')
  if (props.dirty) return t('editorStatus.detail.unsaved')
  if (props.absent === 'new') return t('editorStatus.detail.neverSaved')
  if (props.behind) return t('editorStatus.detail.behind')
  if (props.copy === 'pending') return t('workingCopy.detail.saved')
  return failed.value ? t('editorStatus.detail.savedOnly') : pill.value?.detail ?? t('editorStatus.detail.saved')
})

const when = computed(() => (props.absent !== undefined || !props.savedAt ? undefined : savedWhenText(t, lang.value, formatDate, props.savedAt, Math.max(now.value, props.savedAt))))

const copyWords = computed(() => ({ pending: t('workingCopy.word.saved'), unsaved: t('workingCopy.word.unsaved') }))

const name = computed(() => (lamp.value === null ? t('editorStatus.details') : `${lamp.value.word} — ${lamp.value.detail}`))
const mark = computed(() => (props.hideLiveWord ? unwordedIcon.value : icon.value))

const open = ref(false)
const button = useTemplateRef<{ focus: () => void }>('button')
const jumpId = ref<string | null>(null)

function jump(id: string): void {
  jumpId.value = id
  open.value = false
}

function onClosed(event: Event): void {
  const id = jumpId.value
  if (id === null) return
  jumpId.value = null
  event.preventDefault()
  emit('showBlock', id)
}
</script>

<template>
  <span class="editor-status-group">

    <span class="editor-status-sr" role="status" aria-live="polite">{{ detail }}</span>

    <KestrelUiBadge v-if="pill" v-show="!(hideLiveBadge && published && lamp)" class="editor-status-pill" :variant="published ? 'success' : 'muted'">{{ pill.word }}</KestrelUiBadge>

    <KestrelUiPopover v-if="!neverSaved || lamp" v-model:open="open" side="bottom" align="start" :tooltip="lamp && !hideLiveWord ? '' : lamp?.word ?? name" @close-auto-focus="onClosed">
      <template #trigger>
        <KestrelUiButton ref="button" variant="bare" class="editor-status" :class="{ 'editor-status-live': lamp, 'editor-status--mark': !lamp || hideLiveWord }" :data-state="state" :data-tone="lamp?.tone" :aria-busy="saving || undefined" :aria-label="name">
          <KestrelUiIcon v-if="!lamp" name="info" :size="14" />
          <template v-else>
            <KestrelUiIcon v-if="mark" :name="mark" :size="14" class="editor-status__mark" />
            <span v-else class="editor-status__dot" aria-hidden="true" />
            <span v-if="!hideLiveWord" class="editor-status__word">{{ lamp.word }}</span>
          </template>
        </KestrelUiButton>
      </template>
      <div class="editor-status-details">
        <EditorStatusDetail v-if="!lamp" :detail="detail" :when="when" />
        <EditorStatusDetail v-if="live" :detail="live.detail" :when="live.when" :cause="live.cause" :note="live.note" :fix="live.fix" :reference="live.reference" :failure="live.failure" @jump="jump">
          <DeliveryRetry v-if="live.retry && collection && recordId" :collection="collection" :record-id="recordId" @retried="emit('retried')" @focus-lost="button?.focus()" />
        </EditorStatusDetail>
        <EditorStatusDetail v-if="lamp" :detail="detail" :when="when" />
        <p v-if="copyInfo" class="editor-status-details__copy">{{ copyInfo }}</p>
      </div>
    </KestrelUiPopover>

    <a v-if="online && publicUrl" v-show="!hideOpen" class="editor-status-open" :href="publicUrl" target="_blank" rel="noopener">
      <KestrelUiIcon name="globe" :size="14" />
      <span>{{ t('editorStatus.openPage') }}</span>
    </a>

    <KestrelUiBadge v-if="behind" class="editor-status-behind" variant="warning">{{ t('editorStatus.word.behind') }}</KestrelUiBadge>

    <span v-if="copy || copySlot" class="editor-status-copy" :class="{ 'editor-status-copy--empty': !copy }" :aria-hidden="copy ? undefined : true" :inert="!copy">
      <KestrelUiBadge class="editor-status-copy__badge" variant="warning">{{ copyWords[copy ?? 'pending'] }}</KestrelUiBadge>
      <KestrelUiBadge v-for="(word, key) in copyWords" :key="key" class="editor-status-copy__ghost" variant="warning" aria-hidden="true">
        <span class="editor-status-copy__sample" :data-word="word" />
      </KestrelUiBadge>
    </span>
  </span>
</template>

<style scoped lang="scss">
@use '../assets/scss/mixins';

.editor-status-group {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-8);
}

@media (max-width: 40rem) {
  .editor-status-group {
    gap: var(--k-space-4);
  }
}

.editor-status-sr {
  @include mixins.sr-only;
}

.editor-status {
  --_mark: var(--k-text-muted);
  --_text: var(--k-text-muted);
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-6);
  min-block-size: var(--k-h-target-min);
  padding: 0 var(--k-space-4);
  border-radius: var(--k-radius-sm);
  color: var(--_mark);

  @include mixins.hover {
    background: var(--k-bg-subtle);
  }
  &:active {
    background: var(--k-bg-active);
  }

  &__dot {
    inline-size: var(--k-space-6);
    block-size: var(--k-space-6);
    border-radius: var(--k-radius-full);
    background: var(--_mark);
    flex: none;
  }
  &__mark {
    color: var(--_mark);
  }
  &__word {
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);
    color: var(--_text);
    white-space: nowrap;
  }
  &--mark {
    justify-content: center;
    min-inline-size: var(--k-h-target-min);
  }

  &[data-tone='amber'] {
    --_mark: var(--k-warning-icon);
    --_text: var(--k-warning-text);
  }
  &[data-tone='green'] {
    --_mark: var(--k-success);
    --_text: var(--k-success-text);
  }
  &[data-tone='red'] {
    --_mark: var(--k-danger);
    --_text: var(--k-danger-text);
  }
  &[data-tone='blue'] {
    --_mark: var(--k-info);
    --_text: var(--k-info-text);
  }

  &:focus-visible {
    outline-offset: var(--k-focus-offset);
  }
}

@media (max-width: 342px) {
  .editor-status-pill {
    padding-inline: var(--k-space-4);
  }
}

@media (max-width: 40rem) {
  .editor-status.editor-status-live {
    gap: var(--k-space-4);
  }
}

.editor-status-details {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-12);

  &__copy {
    margin: 0;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}

.editor-status-copy {
  display: inline-grid;
  justify-items: start;

  > * {
    grid-area: 1 / 1;
  }

  &--empty {
    opacity: 0;
    pointer-events: none;
  }

  &__ghost {
    block-size: 0;
    min-block-size: 0;
    padding-block: 0;
    border-block: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
  }

  &__sample::before {
    content: attr(data-word);
  }
}

.editor-status-open {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  text-decoration: none;
  border-radius: var(--k-radius-sm);

  @include mixins.hover {
    color: var(--k-text);
  }

  @media (max-width: 40rem) {
    position: relative;
    justify-content: center;
    min-inline-size: var(--k-h-target-min);
    min-block-size: var(--k-h-target-min);

    span {
      @include mixins.sr-only;
    }
  }
}
</style>
