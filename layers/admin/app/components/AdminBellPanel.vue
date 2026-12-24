<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, useTemplateRef } from 'vue'
import { elementOf } from '../utils/element-of'
import type { InboxStatus } from '#kestrel-admin/composables/useInbox'
import { useInboxTexts, type InboxRow } from '#kestrel-admin/composables/useInboxTexts'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '../utils/display-text'
import type { InboxMessage } from '../utils/inbox'

const props = defineProps<{ items: InboxMessage[]; inBackground: boolean; total: number; loadingMore: boolean; unread: number; status: InboxStatus; failure: DisplayText | null; actionFailure: DisplayText | null }>()
const emit = defineEmits<{
  open: [message: InboxMessage, to: string | undefined]
  markRead: [message: InboxMessage]
  remove: [message: InboxMessage]
  markAll: []
  removeAll: []
  retry: []
  loadMore: []
}>()

const { t } = useT()
const { rowOf } = useInboxTexts(() => props.items, () => props.inBackground)
const entries = computed(() => props.items.map((message) => ({ message, row: rowOf(message) })))
const hasItems = computed(() => props.items.length > 0)
const listless = computed(() => props.status === 'error' && !hasItems.value)
const nothingToReach = computed(() => !hasItems.value && props.status !== 'error')
const title = useTemplateRef<HTMLElement>('title')
const rows = useTemplateRef<{ $el: unknown }>('rows')
const list = computed(() => elementOf(rows.value))
const more = ref(false)
let observer: ResizeObserver | null = null

function measure(): void {
  const el = list.value
  more.value = el !== null && el.scrollHeight - el.scrollTop - el.clientHeight > 1
}

function observe(): void {
  observer?.disconnect()
  if (typeof ResizeObserver === 'undefined' || list.value === null) return
  observer = new ResizeObserver(measure)
  observer.observe(list.value)
}

function openRow(message: InboxMessage, row: InboxRow): void {
  if (!row.loading) emit('open', message, row.to)
}

function onTitleTab(event: KeyboardEvent): void {
  if (event.shiftKey || nothingToReach.value) event.preventDefault()
}

onMounted(() => {
  observe()
  measure()
})
onUnmounted(() => {
  observer?.disconnect()
  observer = null
})
const stopItems = watch([list, () => props.items.length], async () => {
  await nextTick()
  observe()
  measure()
})
onUnmounted(stopItems)

defineExpose({ focusTitle: () => title.value?.focus({ preventScroll: true }) })
</script>

<template>
  <div class="bell-panel">
    <header class="bell-panel__head">
      <p ref="title" class="bell-panel__title" tabindex="-1" @keydown.tab="onTitleTab">{{ t('inbox.title') }}</p>
      <div class="bell-panel__actions">
        <KestrelUiButton variant="ghost" size="sm" :disabled="unread === 0 || listless || status === 'loading'" data-test="inbox-mark-all" @click="emit('markAll')">{{ t('inbox.markAll') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-ghost" size="sm" :disabled="!hasItems || status === 'loading'" data-test="inbox-remove-all" @click="emit('removeAll')">{{ t('inbox.removeAll') }}</KestrelUiButton>
      </div>
    </header>

    <KestrelUiAlert v-if="actionFailure" variant="error" class="bell-panel__alert"><KestrelUiMessageLines :text="actionFailure" /></KestrelUiAlert>
    <KestrelUiAlert v-if="status === 'error'" variant="error" class="bell-panel__alert" data-test="inbox-load-error">
      <KestrelUiMessageLines :text="failure ?? t('inbox.loadError')" />
      <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" data-test="inbox-retry" @click="emit('retry')">{{ t('common.retry') }}</KestrelUiButton></template>
    </KestrelUiAlert>

    <KestrelUiLoadingText v-if="status === 'loading' && !hasItems" class="bell-panel__state">{{ t('inbox.loading') }}</KestrelUiLoadingText>
    <KestrelUiEmptyState v-else-if="!hasItems && status !== 'error'" icon="bell" :title="t('inbox.empty')" :description="t('inbox.emptyHint')" class="bell-panel__empty" />
    <KestrelUiRowList v-if="hasItems" ref="rows" class="bell-panel__list" :data-more="more || undefined" :aria-label="t('inbox.listLabel')" @scroll.passive="measure">
      <KestrelAdminBellRow
        v-for="{ message, row } in entries"
        :key="message.id"
        :message="message"
        :row="row"
        @open="openRow(message, row)"
        @mark-read="emit('markRead', message)"
        @remove="emit('remove', message)"
      />
    </KestrelUiRowList>
    <KestrelUiButton v-if="items.length < total" variant="ghost" size="sm" class="bell-panel__more" :loading="loadingMore" data-test="inbox-more" @click="emit('loadMore')">{{ t('inbox.loadMore') }}</KestrelUiButton>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .bell-panel {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    inline-size: 24rem;
    max-inline-size: 100%;

    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-4) var(--k-space-8);
    }

    &__title {
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4);
      margin-inline-start: calc(-1 * (var(--k-space-8) + var(--k-line)));
    }

    &__more {
      align-self: center;
    }

    &__state {
      justify-content: center;
      min-block-size: 10rem;
      padding: var(--k-space-16) var(--k-space-8);
    }

    &__list {
      display: flex;
      flex-direction: column;
      max-block-size: min(60vh, 28rem);
      overflow-y: auto;
      scroll-padding-block-end: var(--k-space-24);
      border-block-start: 1px solid var(--k-border);

      &[data-more]::after {
        content: '';
        position: sticky;
        inset-block-end: 0;
        flex: none;
        block-size: var(--k-space-24);
        margin-block-start: calc(-1 * var(--k-space-24));
        background: linear-gradient(to bottom, transparent, var(--k-bg-surface));
        pointer-events: none;
      }
    }
  }
}
</style>
