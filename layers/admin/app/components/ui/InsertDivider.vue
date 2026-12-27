<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import { useInsertZone } from '#kestrel-admin/composables/useInsertZone'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'

const props = defineProps<{
  label: string
  disabled?: boolean
  idle?: boolean
  still?: boolean
  reveal?: 'always' | 'hover'
}>()
const emit = defineEmits<{ insert: [] }>()

const touch = useMediaQuery('(hover: none)')
const mode = computed(() => props.reveal ?? (touch.value ? 'always' : 'hover'))

const zone = useInsertZone()
const root = ref<HTMLElement | null>(null)
const open = computed(
  () => mode.value === 'hover' && !props.idle && root.value !== null && zone.open.value === root.value,
)
const openable = computed(() => mode.value === 'hover' && !props.idle && !props.still)

function onFocus(event: FocusEvent) {
  if (root.value && event.target instanceof Element && event.target.matches(':focus-visible')) zone.show(root.value)
}

function onBlur() {
  if (root.value) zone.blur(root.value)
}

onBeforeUnmount(() => {
  if (root.value) zone.forget(root.value)
})
</script>

<template>
  <div
    ref="root"
    class="ui-insert-divider"
    :class="[`ui-insert-divider--${mode}`, { 'ui-insert-divider--idle': idle, 'ui-insert-divider--open': open }]"
    :data-insert-gap="openable ? '' : undefined"
  >
    <div v-if="!idle" class="ui-insert-divider__room">
      <span class="ui-insert-divider__line" aria-hidden="true" />
      <UiButton
        variant="bare"
        class="ui-insert-divider__button"
        :aria-label="label"
        :disabled="disabled"
        @focus="onFocus"
        @blur="onBlur"
        @click="emit('insert')"
      >
        <UiIcon name="plus" :size="16" />
      </UiButton>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-insert-divider {
    --ui-insert-room: calc(var(--k-space-24) + 2 * var(--k-space-8));
    position: relative;
    flex: none;
    height: var(--k-space-4);

    &__room {
      position: absolute;
      inset: 0;
      overflow: clip;
    }

    &__line {
      @include mixins.separator-line(horizontal);
      position: absolute;
      top: var(--k-space-20);
      right: 0;
      left: 0;
      margin-block: 0;
      border-color: var(--k-border-strong);
    }

    &__button {
      @include mixins.focus-ring;
      position: absolute;
      top: var(--k-space-8);
      left: calc(50% - var(--k-space-24) / 2);
      display: flex;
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

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-bg-canvas);
          color: var(--k-text);
        }
      }

      &:disabled {
        cursor: default;
        color: var(--k-disabled-text);
      }
    }

    &--always:not(.ui-insert-divider--idle) {
      height: var(--ui-insert-room);
    }

    &--hover {
      transition: height var(--k-duration) var(--k-ease);

      .ui-insert-divider__line,
      .ui-insert-divider__button {
        opacity: 0;
      }

      .ui-insert-divider__button {
        pointer-events: none;
      }
    }

    &--open {
      height: var(--ui-insert-room);

      .ui-insert-divider__line,
      .ui-insert-divider__button {
        opacity: 1;
        transition: opacity 0s var(--k-duration);
      }

      .ui-insert-divider__button {
        pointer-events: auto;
      }

      .ui-insert-divider__button::before {
        content: '';
        position: absolute;
        inset: calc(-1 * var(--k-space-8)) -100vw;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      &--hover {
        transition-duration: 0s;
      }
      &--open .ui-insert-divider__line,
      &--open .ui-insert-divider__button {
        transition-delay: 0s;
      }
    }
  }
}
</style>
