<script setup lang="ts">
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  index: number
  total: number
  disabled?: boolean
  duplicateBlocked?: boolean
}>()

const emit = defineEmits<{
  move: [dir: -1 | 1]
  end: [dir: -1 | 1]
  duplicate: []
  remove: []
}>()

const { t } = useT()

function onPress(event: Event) {
  const arrow = event.target instanceof Element ? event.target.closest('.ui-repeater__move[aria-disabled="true"]') : null
  if (arrow) emit('end', arrow.getAttribute('data-dir') === 'up' ? -1 : 1)
}
</script>

<template>
  <div class="ui-repeater__actions" @click.capture="onPress">
    <UiButton
      variant="icon"
      class="ui-repeater__move"
      :aria-label="t('field.repeater.move_up', { n: index + 1 })"
      data-dir="up"
      :disabled="disabled"
      :aria-disabled="index === 0 ? 'true' : undefined"
      @click="emit('move', -1)"
    >
      <UiIcon name="arrow-up" :size="16" />
    </UiButton>
    <UiButton
      variant="icon"
      class="ui-repeater__move"
      :aria-label="t('field.repeater.move_down', { n: index + 1 })"
      data-dir="down"
      :disabled="disabled"
      :aria-disabled="index === total - 1 ? 'true' : undefined"
      @click="emit('move', 1)"
    >
      <UiIcon name="arrow-down" :size="16" />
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
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__actions {
      display: flex;
      flex: none;
    }

    &__move,
    &__duplicate,
    &__remove {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--k-h-control-sm);
      height: var(--k-h-control-sm);
      padding: 0;
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      cursor: pointer;
      color: var(--k-text-secondary);
      transition:
        background-color var(--k-duration) var(--k-ease),
        color var(--k-duration) var(--k-ease);

      @include mixins.hover {
        &:not(:disabled, [aria-disabled='true']) {
          background: var(--k-bg-subtle);
          color: var(--k-text);
        }
      }

      &:disabled,
      &[aria-disabled='true'] {
        color: var(--k-disabled-text);
        cursor: not-allowed;
      }
    }

    &__duplicate-gap {
      width: var(--k-h-control-sm);
      height: var(--k-h-control-sm);
    }

    &__remove {
      color: var(--k-danger-text);

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-danger-tint);
          color: var(--k-danger-text);
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      &__move,
      &__duplicate,
      &__remove { transition: none; }
    }
  }
}
</style>
