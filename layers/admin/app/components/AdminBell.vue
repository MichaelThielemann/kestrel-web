<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useInbox } from '#kestrel-admin/composables/useInbox'
import { useT } from '#kestrel-admin/composables/useT'
import { badgeCount, type InboxMessage } from '../utils/inbox'

const { t } = useT()
const capabilities = useCapabilities()
const open = ref(false)
const confirmRemoveAll = ref(false)
const trigger = ref<{ focus: () => void } | null>(null)
const panel = ref<{ focusTitle: () => void } | null>(null)
const inbox = useInbox(open)

const label = computed(() =>
  inbox.unread.value > 0 ? t('inbox.triggerUnread', { count: inbox.unread.value }) : t('inbox.trigger'),
)
const available = computed(() => capabilities.has('inboxMessages'))

function onOpen(value: boolean): void {
  open.value = value
  if (value) void inbox.load()
}

function onOpenAutoFocus(event: Event): void {
  event.preventDefault()
  panel.value?.focusTitle()
}

async function openMessage(message: InboxMessage, to: string | undefined): Promise<void> {
  if (!message.read) void inbox.markRead([message.id])
  if (to === undefined) return
  open.value = false
  await navigateTo(to)
}

function askRemoveAll(): void {
  open.value = false
  confirmRemoveAll.value = true
}

async function removeAll(): Promise<void> {
  confirmRemoveAll.value = false
  await inbox.removeAll()
  await nextTick()
  trigger.value?.focus()
}

function cancelRemoveAll(value: boolean): void {
  confirmRemoveAll.value = value
  if (!value) void nextTick(() => trigger.value?.focus())
}
</script>

<template>
  <template v-if="available">
    <KestrelUiPopover
      :open="open"
      align="end"
      :label="t('inbox.title')"
      @update:open="onOpen"
      @open-auto-focus="onOpenAutoFocus"
    >
      <template #trigger>
        <KestrelUiButton
          ref="trigger"
          variant="icon"
          size="md"
          class="admin-bell"
          :aria-label="label"
          data-test="inbox-bell"
        >
          <KestrelUiIcon name="bell" :size="18" />
          <KestrelUiBadge
            v-if="inbox.unread.value > 0"
            variant="counter"
            tone="accent"
            size="sm"
            class="admin-bell__count"
            aria-hidden="true"
            >{{ badgeCount(inbox.unread.value) }}</KestrelUiBadge
          >
        </KestrelUiButton>
      </template>
      <KestrelAdminBellPanel
        ref="panel"
        :items="inbox.items.value"
        :in-background="inbox.inBackground.value"
        :total="inbox.total.value"
        :loading-more="inbox.loadingMore.value"
        :unread="inbox.unread.value"
        :status="inbox.status.value"
        :failure="inbox.failure.value"
        :action-failure="inbox.actionFailure.value"
        @open="openMessage"
        @mark-read="(message) => inbox.markRead([message.id])"
        @remove="(message) => inbox.remove([message.id])"
        @mark-all="inbox.markAllRead()"
        @remove-all="askRemoveAll"
        @retry="inbox.load()"
        @load-more="inbox.loadMore()"
      />
    </KestrelUiPopover>

    <KestrelUiDialog
      :open="confirmRemoveAll"
      :title="t('inbox.removeAllTitle')"
      :description="t('inbox.removeAllText')"
      @update:open="cancelRemoveAll"
    >
      <template #footer>
        <KestrelUiDialogCancel @cancel="cancelRemoveAll(false)" />
        <KestrelUiButton variant="danger-primary" data-test="inbox-remove-all-confirm" @click="removeAll">{{
          t('inbox.removeAllConfirm')
        }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </template>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-bell {
    position: relative;

    .admin-bell__count[data-variant='counter'] {
      position: absolute;
      inset-block-start: calc(-1 * var(--k-space-6));
      inset-inline-end: calc(-1 * var(--k-space-4));
      pointer-events: none;
    }
  }
}
</style>
