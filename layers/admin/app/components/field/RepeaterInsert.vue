<script setup lang="ts">
import UiIcon from '../ui/Icon.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  at: number
  full?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ insert: [] }>()
const { t } = useT()
</script>

<template>
  <div class="ui-repeater__insert-zone" :class="{ 'ui-repeater__insert-zone--idle': full }">
    <KestrelUiButton
      v-if="!full"
      variant="icon"
      class="ui-repeater__insert"
      :aria-label="t('field.repeater.insert_label', { n: at })"
      :disabled="disabled"
      @click="emit('insert')"
    >
      <UiIcon name="plus" :size="16" />
    </KestrelUiButton>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__insert-zone {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      height: var(--k-space-4);

      &::before {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: 50%;
        transform: translateY(-50%);
        height: var(--k-line);
        background: var(--k-border-strong);
        opacity: 0;
        transition: opacity var(--k-duration) var(--k-ease);
      }

      &--idle::before { display: none; }

      &:not(.ui-repeater__insert-zone--idle)::after {
        content: '';
        position: absolute;
        inset: calc(-1 * var(--k-space-4)) 0;
      }

      &:hover,
      &:focus-within {
        &::before { opacity: 1; }
        .ui-repeater__insert { opacity: 1; pointer-events: auto; }
      }

      &:focus-within .ui-repeater__insert { transition: none; }
    }

    &__insert {
      @include mixins.focus-ring;
      position: relative;
      z-index: 1;
      display: flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: var(--k-space-24);
      height: var(--k-space-24);
      padding: 0;
      border: var(--k-line) solid var(--k-border-strong);
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-surface);
      cursor: pointer;
      color: var(--k-text-secondary);
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--k-duration) var(--k-ease);

      &:hover:not(:disabled) {
        background: var(--k-bg-canvas);
        color: var(--k-text);
      }

      &:disabled { cursor: default; }
    }

    @media (hover: none) {
      &__insert-zone {
        height: var(--k-space-24);

        &::before { opacity: 1; }
        &:not(.ui-repeater__insert-zone--idle)::after { content: none; }
      }

      &__insert-zone--idle { height: var(--k-space-4); }
      &__insert { opacity: 1; pointer-events: auto; }
    }

    @media (prefers-reduced-motion: reduce) {
      &__insert,
      &__insert-zone::before { transition: none; }
    }
  }
}
</style>
