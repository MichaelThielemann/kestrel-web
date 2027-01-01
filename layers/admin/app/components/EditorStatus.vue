<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import DeliveryRecheck from './DeliveryRecheck.vue'
import DeliveryRetry from './DeliveryRetry.vue'
import EditorStatusDetail from './EditorStatusDetail.vue'
import { useDeliveryLamp, type DeliveryLampSource } from '../composables/useDeliveryLamp'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { savedWhenText } from '../utils/saved-when'
import type { FormAbsence } from '../utils/save-button-state'

const props = defineProps<
  DeliveryLampSource & {
    dirty: boolean
    saving?: boolean

    behind?: boolean

    stateWord?: string

    publicUrl?: string

    absent?: FormAbsence

    neverSaved?: boolean

    copy?: boolean
    copySlot?: boolean
    copyInfo?: string

    hideOpen?: boolean

    hideLiveWord?: boolean
    briefWithCopy?: boolean

    addressField?: string
  }
>()
const emit = defineEmits<{ showBlock: [id: string]; showPlace: [pointer: string]; retried: []; recheck: [] }>()
const { t } = useT()
const { lang, formatDate } = useAdminFormat()

const CLOCK_TICK_MS = 30_000

const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, CLOCK_TICK_MS)
})
onUnmounted(() => {
  if (clock !== null) clearInterval(clock)
  clock = null
})

const { live, lamp, icon, unwordedIcon, online, loading, unread, failed } = useDeliveryLamp(() => props)

const published = computed(() => props.workflow !== undefined && props.status === props.workflow.live)
const pill = computed<{ word: string; detail: string } | null>(() => {
  const workflow = props.workflow
  if (!workflow) return null
  if (props.status === workflow.draft)
    return { word: t('editorStatus.word.draft'), detail: t('editorStatus.detail.draft') }
  if (workflow.done !== undefined && props.status === workflow.done)
    return { word: t('editorStatus.word.finished'), detail: t('editorStatus.detail.finished') }
  if (published.value) return { word: t('editorStatus.word.published'), detail: t('editorStatus.detail.published') }
  return props.stateWord === undefined ? null : { word: props.stateWord, detail: t('editorStatus.detail.state') }
})

const publishedShows = computed(
  () => published.value && !unread.value && (props.deliveryEnabled !== true || online.value),
)

const pillBrief = computed(() => props.briefWithCopy === true && props.copy === true && published.value)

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
  if (props.copy) return t('workingCopy.detail.saved')
  return failed.value || unread.value || loading.value
    ? t('editorStatus.detail.savedOnly')
    : (pill.value?.detail ?? t('editorStatus.detail.saved'))
})

const spoken = computed(() => {
  const state = live.value
  if (!unread.value || state === null || props.deliveryWait === 'pending') return detail.value
  const said = props.deliveryLoading ? t('editorStatus.live.unknown') : (state.unreadNote ?? state.detail)
  return `${detail.value} ${said}`
})

const when = computed(() =>
  props.absent !== undefined || !props.savedAt
    ? undefined
    : savedWhenText(t, lang.value, formatDate, props.savedAt, Math.max(now.value, props.savedAt)),
)

const TONE_VARIANTS = { blue: 'info', neutral: 'muted', amber: 'warning', green: 'success', red: 'danger' } as const
const mark = computed(() => (props.hideLiveWord ? unwordedIcon.value : icon.value))
const tip = computed(() => (props.hideLiveWord && lamp.value !== null ? lamp.value.word : t('editorStatus.details')))

const open = ref(false)
const button = useTemplateRef<{ focus: () => void }>('button')
let leave: (() => void) | null = null

function leaveFor(go: () => void): void {
  leave = go
  open.value = false
}

function onClosed(event: Event): void {
  const go = leave
  if (go === null) return
  leave = null
  event.preventDefault()
  go()
}
</script>

<template>
  <span class="editor-status-group">
    <span class="editor-status-sr" role="status" aria-live="polite">{{ spoken }}</span>

    <span v-if="pill || !neverSaved || lamp || online" class="editor-status-lead ui-help-pair">
      <KestrelUiTooltip v-if="pill" side="bottom" :disabled="!pillBrief">
        <KestrelUiBadge
          class="editor-status-pill"
          even-mark
          :wordless="pillBrief"
          :variant="publishedShows ? 'success' : 'muted'"
          >{{ pill.word }}</KestrelUiBadge
        >
        <template #content>{{ pill.word }}</template>
      </KestrelUiTooltip>

      <KestrelUiPopover
        v-if="!neverSaved || lamp"
        v-model:open="open"
        side="bottom"
        align="start"
        :tooltip="tip"
        @close-auto-focus="onClosed"
      >
        <template #trigger>
          <KestrelUiButton
            ref="button"
            variant="bare"
            class="editor-status"
            :data-state="state"
            :aria-busy="saving || undefined"
            :aria-label="t('editorStatus.details')"
          >
            <KestrelUiIcon name="info" :size="16" />
          </KestrelUiButton>
        </template>
        <div class="editor-status-details">
          <EditorStatusDetail v-if="!lamp" :detail="detail" :when="when" />
          <EditorStatusDetail
            v-if="live"
            :detail="live.detail"
            :when="live.when"
            :cause="live.cause"
            :note="live.note"
            :fix="live.fix"
            :reference="live.reference"
            :failure="live.failure"
            :unread-note="live.unreadNote"
            @jump="(id) => leaveFor(() => emit('showBlock', id))"
            @place="(pointer) => leaveFor(() => emit('showPlace', pointer))"
          >
            <KestrelUiButton
              v-if="live.address && addressField"
              type="button"
              variant="secondary"
              size="sm"
              class="editor-status-to-address"
              @click="leaveFor(() => emit('showPlace', `/${addressField}`))"
              >{{ t('editorStatus.failure.toAddress') }}</KestrelUiButton
            >
            <DeliveryRecheck
              v-if="live.recheck"
              :busy="deliveryLoading === true"
              :again="live.unreadNote !== undefined"
              @recheck="emit('recheck')"
              @focus-lost="button?.focus()"
            />
            <DeliveryRetry
              v-if="live.retry && collection && recordId"
              :collection="collection"
              :record-id="recordId"
              @retried="emit('retried')"
              @focus-lost="button?.focus()"
            />
          </EditorStatusDetail>
          <EditorStatusDetail v-if="lamp" :detail="detail" :when="when" />
          <p v-if="copyInfo && detail !== t('workingCopy.detail.saved')" class="editor-status-details__copy">
            {{ copyInfo }}
          </p>
        </div>
      </KestrelUiPopover>

      <a
        v-if="online && !unread && publicUrl"
        v-show="!hideOpen"
        class="editor-status-open"
        :href="publicUrl"
        target="_blank"
        rel="noopener"
      >
        <KestrelUiIcon name="globe" :size="14" />
        <span>{{ t('editorStatus.openPage') }}</span>
      </a>
    </span>

    <KestrelUiTooltip v-if="lamp" side="bottom" :disabled="!hideLiveWord">
      <KestrelUiBadge
        class="editor-status-live"
        even-mark
        :wordless="hideLiveWord"
        :data-tone="lamp.tone"
        :variant="TONE_VARIANTS[lamp.tone]"
        :icon="mark"
        :dot="!mark"
      >
        <span class="editor-status__word">{{ lamp.word }}</span>
      </KestrelUiBadge>
      <template #content>{{ lamp.word }}</template>
    </KestrelUiTooltip>

    <span
      v-if="copy || copySlot"
      class="editor-status-copy"
      :class="{ 'editor-status-copy--empty': !copy }"
      :aria-hidden="copy ? undefined : true"
      :inert="!copy"
    >
      <KestrelUiBadge class="editor-status-copy__badge" variant="warning">{{
        t('workingCopy.word.saved')
      }}</KestrelUiBadge>
    </span>

    <KestrelUiBadge v-if="behind && absent !== 'gone'" class="editor-status-behind" variant="warning">{{
      t('editorStatus.word.behind')
    }}</KestrelUiBadge>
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
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-block-size: var(--k-h-target-min);
  min-inline-size: var(--k-h-target-min);
  padding: 0 var(--k-space-4);
  border-radius: var(--k-radius-sm);
  color: var(--k-text-muted);

  @include mixins.hover {
    background: var(--ui-button-hover, var(--k-bg-subtle));
  }
  &:active {
    background: var(--k-bg-active);
  }

  &:focus-visible {
    outline-offset: var(--k-focus-offset);
  }
}

.editor-status-lead {
  white-space: nowrap;

  > * + .editor-status-open {
    margin-inline-start: var(--k-space-8);
  }
}

@media (max-width: 40rem) {
  .editor-status-lead > * + .editor-status-open {
    margin-inline-start: var(--k-space-4);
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
  display: inline-flex;

  &--empty {
    opacity: 0;
    pointer-events: none;
  }
}

.editor-status-to-address {
  align-self: flex-start;
}

.editor-status-open {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-4);
  font-size: var(--k-text-md);
  font-weight: var(--k-weight-medium);
  line-height: var(--k-leading-md);
  color: var(--k-accent);
  text-decoration: none;
  border-radius: var(--k-radius-sm);

  &:visited {
    color: var(--k-link-visited);
  }
  @include mixins.hover {
    color: var(--k-accent-hover);
  }
  &:active {
    color: var(--k-accent-active);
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
