<script setup lang="ts">
import { computed } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { useT } from '#kestrel-admin/composables/useT'
import type { InboxRow } from '#kestrel-admin/composables/useInboxTexts'
import type { InboxMessage } from '../utils/inbox'

const props = defineProps<{ message: InboxMessage; row: InboxRow }>()
const emit = defineEmits<{ open: []; markRead: []; remove: [] }>()

const { t } = useT()
const actions = computed<MenuItem[]>(() => [
  { value: 'read', icon: 'check', label: t('inbox.markRead'), disabled: props.message.read },
  { value: 'remove', icon: 'trash', label: t('inbox.remove'), danger: true },
])

function choose(value: string): void {
  if (value === 'read') emit('markRead')
  else emit('remove')
}
</script>

<template>
  <li class="bell-row" :class="{ 'bell-row--unread': !message.read }" :data-unread="!message.read || undefined">
    <span class="bell-row__dot"><KestrelUiStatusDot v-if="!message.read" tone="accent" /></span>
    <div class="bell-row__main">
      <KestrelUiButton variant="bare" class="bell-row__open" @click="emit('open')">
        <span class="bell-row__content">
          <span v-if="!message.read" class="bell-row__sr">{{ t('inbox.unreadMark') }}</span>
          <span class="bell-row__text"
            ><span class="bell-row__headline">{{ row.text }}</span
            >{{ row.rest }}</span
          >
          <KestrelUiFailureLines
            v-if="row.detail || row.fix"
            as="span"
            class="bell-row__detail"
            :cause="row.detail"
            :fix="row.fix"
          />
        </span>
        <KestrelUiSpinner v-if="row.loading" :size="16" class="bell-row__loading" />
        <KestrelUiIcon v-else-if="row.to" name="chevron-right" :size="16" class="bell-row__link" />
      </KestrelUiButton>
      <span class="bell-row__time"><KestrelUiRelativeTime :at="message.createdAt" /></span>
    </div>
    <KestrelUiActionMenu :items="actions" :label="t('inbox.rowActions')" @select="choose" />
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
    padding: var(--k-space-6) var(--k-space-4) var(--k-space-6) var(--k-space-2);

    &__dot {
      display: grid;
      place-items: center;
      block-size: var(--k-h-control-sm);
    }

    &--unread {
      .bell-row__headline {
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
      padding: calc((var(--k-h-control-sm) - var(--k-leading-sm)) / 2) var(--k-space-6);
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
      overflow-wrap: anywhere;
    }

    &__link,
    &__loading {
      flex: none;
      color: var(--k-text-secondary);
    }

    &__time {
      padding-inline: var(--k-space-6);
      padding-block-end: calc((var(--k-h-control-sm) - var(--k-leading-sm)) / 2 + var(--k-space-4));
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
