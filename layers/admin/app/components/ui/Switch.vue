<script setup lang="ts">
withDefaults(defineProps<{ label: string, disabled?: boolean }>(), { disabled: false })

const model = defineModel<boolean>({ default: false })
</script>

<template>
  <button
    type="button"
    role="switch"
    class="ui-switch"
    :aria-checked="model"
    :disabled="disabled"
    @click="model = !model"
  >
    <span class="ui-switch__track" aria-hidden="true"><span class="ui-switch__thumb" /></span>
    <span class="ui-switch__label">{{ label }}</span>
  </button>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-switch {
    @include mixins.focus-ring;
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-6);
    min-height: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: var(--k-radius-sm);
    background: none;
    color: var(--k-text);
    font: inherit;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    text-align: start;
    cursor: pointer;

    &:focus-visible {
      outline-offset: var(--k-focus-offset);
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    &__track {
      position: relative;
      flex: none;
      width: 2.25rem;
      height: 1.25rem;
      border: 1px solid var(--k-border-strong);
      border-radius: var(--k-radius-full);
      background: var(--k-bg-surface);
    }

    &__thumb {
      position: absolute;
      top: 50%;
      left: 0.1875rem;
      width: 0.75rem;
      height: 0.75rem;
      border-radius: var(--k-radius-full);
      background: var(--k-border-strong);
      transform: translateY(-50%);
    }

    &[aria-checked='true'] .ui-switch__track {
      border-color: var(--k-accent);
      background: var(--k-accent);
    }

    &[aria-checked='true'] .ui-switch__thumb {
      left: calc(100% - 0.9375rem);
      background: var(--k-on-accent);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .ui-switch__thumb {
      transition: left var(--k-duration) var(--k-ease);
    }
  }
}
</style>
