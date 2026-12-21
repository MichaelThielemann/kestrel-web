<script setup lang="ts">
import { computed } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { useT } from '#kestrel-admin/composables/useT'
import { inboxLink, inboxText, type InboxMessage } from '../utils/inbox'

const props = defineProps<{ message: InboxMessage }>()
const emit = defineEmits<{ open: []; markRead: []; remove: [] }>()

const { t } = useT()
const text = computed(() => inboxText(t, props.message))
const linked = computed(() => inboxLink(props.message) !== undefined)
const actions = computed<MenuItem[]>(() => [
  { value: 'read', label: t('inbox.markRead'), disabled: props.message.read },
  { value: 'remove', label: t('inbox.remove'), danger: true },
])

function choose(value: string): void {
  if (value === 'read') emit('markRead')
  else emit('remove')
}
</script>

<template>
  <li class="bell-row" :class="{ 'bell-row--unread': !message.read }" :data-unread="!message.read || undefined">
    <span class="bell-row__dot" aria-hidden="true" />
    <div class="bell-row__main">
      <KestrelUiButton variant="bare" class="bell-row__open" @click="emit('open')">
        <span class="bell-row__content">
          <span v-if="!message.read" class="bell-row__sr">{{ t('inbox.unreadMark') }}</span>
          <span class="bell-row__text">{{ text.text }}</span>
          <span v-if="text.detail" class="bell-row__detail">{{ text.detail }}</span>
        </span>
        <KestrelUiIcon v-if="linked" name="chevron-right" :size="16" class="bell-row__link" />
      </KestrelUiButton>
      <span class="bell-row__time"><KestrelUiRelativeTime :at="message.createdAt" /></span>
    </div>
    <KestrelUiActionMenu :items="actions" :label="t('inbox.rowActions')" trigger-class="ui-button--icon ui-button--icon-sm" @select="choose">
      <KestrelUiIcon name="more-horizontal" :size="16" />
    </KestrelUiActionMenu>
  </li>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .bell-row {
    display: grid;
    grid-template-columns: var(--k-space-8) minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--k-space-8);
    padding: var(--k-space-8) var(--k-space-4) var(--k-space-8) var(--k-space-2);
    border-block-end: 1px solid var(--k-border);

    &:last-child {
      border-block-end: 0;
    }

    &__dot {
      inline-size: var(--k-space-8);
      block-size: var(--k-space-8);
      margin-block-start: var(--k-space-6);
      border-radius: var(--k-radius-full);
      background: transparent;
    }

    &--unread {
      .bell-row__dot {
        background: var(--k-accent);
      }

      .bell-row__text {
        font-weight: var(--k-weight-bold);
      }
    }

    &__main {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      min-inline-size: 0;
    }

    &__open {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--k-space-8);
      inline-size: 100%;
      padding: var(--k-space-4) var(--k-space-6);
      text-align: start;
      color: var(--k-text);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      @include mixins.focus-ring;
    }

    &__content {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-2);
      min-inline-size: 0;
    }

    &__text {
      overflow-wrap: anywhere;
    }

    &__link {
      flex: none;
      margin-block-start: var(--k-space-2);
      color: var(--k-text-secondary);
    }

    &__detail {
      overflow-wrap: anywhere;
      color: var(--k-text-secondary);
    }

    &__time {
      padding-inline: var(--k-space-6);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__sr {
      @include mixins.sr-only;
    }
  }
}
</style>
