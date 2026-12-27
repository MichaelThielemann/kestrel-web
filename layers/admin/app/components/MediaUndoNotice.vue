<script setup lang="ts">
import type { UndoNotice } from '../composables/useMediaUndo'
import { noticeIcon } from '../utils/notice-icon'
import { useQuietDisclosure } from '#kestrel-admin/composables/useQuietDisclosure'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ notice: UndoNotice | null }>()
const emit = defineEmits<{ dismiss: [] }>()
const { t } = useT()
const { quiet, onUse, onLeave } = useQuietDisclosure(() => props.notice)
</script>

<template>
  <div class="media-undo" :class="notice ? `media-undo--${notice.type}` : 'media-undo--idle'">
    <div class="media-undo__text">
      <KestrelUiIcon v-if="notice" :name="noticeIcon[notice.type]" :size="16" class="media-undo__icon" />
      <div
        class="media-undo__message"
        role="status"
        :aria-live="quiet ? 'off' : 'polite'"
        @focusin="onUse"
        @click.capture="onUse"
        @focusout="onLeave"
      >
        <KestrelUiMessageLines :text="notice?.message ?? ''" />
      </div>
    </div>
    <div v-if="notice" class="media-undo__actions">
      <KestrelUiButton
        v-if="notice.undo"
        size="sm"
        variant="ghost"
        icon="rotate-ccw"
        data-test="media-undo"
        @click="notice.undo()"
        >{{ t('media.trash.undo') }}</KestrelUiButton
      >
      <KestrelUiButton
        v-if="notice.retry"
        size="sm"
        variant="ghost"
        icon="rotate-cw"
        data-test="media-copy-retry"
        @click="notice.retry()"
        >{{ t('media.trash.copyRetry') }}</KestrelUiButton
      >
      <KestrelUiDismissButton @dismiss="emit('dismiss')" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-undo {
  --_tone: var(--k-info);
  --_tint: var(--k-info-tint);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6);
  padding: var(--k-space-4) var(--k-space-4) var(--k-space-4) calc(var(--k-space-10) + var(--k-line));
  border: var(--k-line) solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--_tint);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  &--success {
    --_tone: var(--k-success);
    --_tint: var(--k-success-tint);
  }
  &--error {
    --_tone: var(--k-danger);
    --_tint: var(--k-danger-tint);
  }
  &--warning {
    --_tone: var(--k-warning-icon);
    --_tint: var(--k-warning-tint);
  }

  &--idle {
    position: absolute;
    padding: 0;
    border: 0;
    background: none;

    .media-undo__message {
      @include mixins.sr-only;
    }
  }

  &__text {
    display: flex;
    align-items: flex-start;
    flex: 1 1 12rem;
    gap: var(--k-space-8);
    min-width: 0;
  }

  &__icon {
    flex: none;
    margin-block-start: var(--k-space-2);
    color: var(--_tone);
  }

  &__message {
    min-width: 0;
    margin: 0;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
    margin-inline-start: auto;
  }

  @media (width <= 600px) {
    &__text {
      flex-basis: 100%;
    }
  }
}
</style>
