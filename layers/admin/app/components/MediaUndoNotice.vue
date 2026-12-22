<script setup lang="ts">
import type { UndoNotice } from '../composables/useMediaUndo'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ notice: UndoNotice | null }>()
const emit = defineEmits<{ dismiss: [] }>()
const { t } = useT()
</script>

<template>
  <div class="media-undo" :class="notice ? `media-undo--${notice.type}` : 'media-undo--idle'">
    <p class="media-undo__message" role="status" aria-live="polite"><KestrelUiMessageLines :text="notice?.message ?? ''" /></p>
    <div v-if="notice" class="media-undo__actions">
      <KestrelUiButton v-if="notice.undo" size="sm" variant="ghost" icon="rotate-ccw" data-test="media-undo" @click="notice.undo()">{{ t('media.trash.undo') }}</KestrelUiButton>
      <KestrelUiButton v-if="notice.retry" size="sm" variant="ghost" icon="rotate-cw" data-test="media-copy-retry" @click="notice.retry()">{{ t('media.trash.copyRetry') }}</KestrelUiButton>
      <KestrelUiButton size="sm" variant="ghost" icon="x" :aria-label="t('toast.dismiss')" @click="emit('dismiss')" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-undo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6);
  padding: var(--k-space-4) var(--k-space-4) var(--k-space-4) var(--k-space-8);
  border: 1px solid var(--k-border);
  border-inline-start: 4px solid var(--k-border-strong);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  &--success { border-inline-start-color: var(--k-success); }
  &--error { border-inline-start-color: var(--k-danger); }
  &--warning { border-inline-start-color: var(--k-warning-icon); }
  &--info { border-inline-start-color: var(--k-accent); }

  &--idle {
    position: absolute;
    padding: 0;
    border: 0;

    .media-undo__message { @include mixins.sr-only; }
  }

  &__message {
    flex: 1 1 12rem;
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
    &__message { flex-basis: 100%; }
  }
}
</style>
