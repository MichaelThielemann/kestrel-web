<script setup lang="ts">
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  index: number
  total: number
  disabled?: boolean
  duplicateBlocked?: boolean
  readonly?: boolean
}>()

const emit = defineEmits<{
  dragstart: [event: DragEvent]
  move: [dir: -1 | 1]
  duplicate: []
  remove: []
}>()

const { t } = useT()
</script>

<template>
  <div class="ui-repeater__row" :class="{ 'ui-repeater__row--readonly': readonly }" role="group" :aria-label="t('field.repeater.item_label', { n: index + 1 })">
    <div
      v-if="!readonly"
      class="ui-repeater__gutter"
      :draggable="!disabled"
      aria-hidden="true"
      @dragstart="emit('dragstart', $event)"
    >
      <span class="ui-repeater__index">{{ index + 1 }}</span>
      <UiIcon name="grip" :size="16" />
    </div>

    <slot />

    <div v-if="!readonly" class="ui-repeater__actions">
      <UiButton
        variant="icon"
        class="ui-repeater__move"
        :aria-label="t('field.repeater.move_up', { n: index + 1 })"
        :disabled="disabled || index === 0"
        @click="emit('move', -1)"
      >
        <UiIcon name="chevron-up" :size="16" />
      </UiButton>
      <UiButton
        variant="icon"
        class="ui-repeater__move"
        :aria-label="t('field.repeater.move_down', { n: index + 1 })"
        :disabled="disabled || index === total - 1"
        @click="emit('move', 1)"
      >
        <UiIcon name="chevron-down" :size="16" />
      </UiButton>
      <UiButton
        v-if="!duplicateBlocked"
        variant="icon"
        class="ui-repeater__duplicate"
        :aria-label="t('field.repeater.duplicate_label', { n: index + 1 })"
        :disabled="disabled"
        @click="emit('duplicate')"
      >
        <UiIcon name="copy" :size="16" />
      </UiButton>
      <span v-else class="ui-repeater__duplicate-gap" aria-hidden="true" />
      <UiButton
        variant="icon"
        class="ui-repeater__remove"
        :aria-label="t('field.repeater.remove_label', { n: index + 1 })"
        :disabled="disabled"
        @click="emit('remove')"
      >
        <UiIcon name="trash" :size="16" />
      </UiButton>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--k-space-6);
      align-items: start;
      padding: var(--k-space-8);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);

      &--readonly { grid-template-columns: minmax(0, 1fr); }

      @include mixins.hover { .ui-repeater__actions { opacity: 1; } }
      &:focus-within .ui-repeater__actions { opacity: 1; transition: none; }
    }

    &__row-wrap--over .ui-repeater__row {
      outline: var(--k-line-strong) solid var(--k-accent);
      outline-offset: calc(-1 * var(--k-line-strong));
    }

    &__gutter {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--k-space-4);
      padding-top: var(--k-space-4);
      cursor: grab;
      color: var(--k-text-secondary);
      user-select: none;

      &:active { cursor: grabbing; }
    }

    &__index {
      font-size: var(--k-text-md);
      line-height: 1;
    }

    &__actions {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      opacity: 0;
      transition: opacity var(--k-duration) var(--k-ease);
    }

    @media (hover: none) {
      &__actions { opacity: 1; }
    }

    &__move,
    &__duplicate,
    &__remove {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      border: 1px solid transparent;
      border-radius: var(--k-radius-sm);
      background: transparent;
      cursor: pointer;
      color: var(--k-text-secondary);
      transition:
        background-color var(--k-duration) var(--k-ease),
        border-color var(--k-duration) var(--k-ease),
        color var(--k-duration) var(--k-ease);

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-bg-subtle);
          border-color: var(--k-border);
          color: var(--k-text);
        }
      }

      &:disabled {
        color: var(--k-disabled-text);
        cursor: not-allowed;
      }
    }

    &__duplicate-gap {
      width: 1.75rem;
      height: 1.75rem;
    }

    &__remove {
      color: var(--k-danger-text);

      @include mixins.hover {
        &:not(:disabled) {
          color: var(--k-danger-text);
          border-color: var(--k-danger);
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      &__actions,
      &__move,
      &__duplicate,
      &__remove { transition: none; }
    }
  }
}
</style>
