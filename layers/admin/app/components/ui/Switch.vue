<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{ label: string; disabled?: boolean; labelHidden?: boolean }>(), {
  disabled: false,
  labelHidden: false,
})

const model = defineModel<boolean>({ default: false })
const { t } = useT()
</script>

<template>
  <button
    type="button"
    role="switch"
    class="ui-switch"
    :aria-checked="model"
    :data-word="model ? t('switch.on') : t('switch.off')"
    :disabled="disabled"
    @click="model = !model"
  >
    <span class="ui-switch__track" aria-hidden="true"><span class="ui-switch__thumb" /></span>
    <span class="ui-switch__label" :class="{ 'ui-switch__label--hidden': labelHidden }">{{ label }}</span>
  </button>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-switch {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-8);
    inline-size: fit-content;
    max-inline-size: 100%;
    min-block-size: var(--ui-control-h, 28px);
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

    &::after {
      content: attr(data-word) / '';
      order: 2;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__label {
      order: 1;

      &--hidden {
        @include mixins.sr-only;
      }
    }

    &__track {
      position: relative;
      order: 3;
      flex: none;
      box-sizing: border-box;
      width: 44px;
      height: 24px;
      border: var(--k-line-strong) solid var(--k-border-strong);
      border-radius: var(--k-radius-full);
      background: var(--k-bg-surface);
    }

    &__thumb {
      position: absolute;
      top: var(--k-space-2);
      left: var(--k-space-2);
      width: 16px;
      height: 16px;
      border-radius: var(--k-radius-full);
      background: var(--k-text-muted);
    }

    &[aria-checked='true'] .ui-switch__track {
      border-color: var(--k-accent);
      background: var(--k-accent);
    }

    &[aria-checked='true'] .ui-switch__thumb {
      left: calc(100% - 16px - var(--k-space-2));
      background: var(--k-on-accent);
    }

    @include mixins.hover {
      &:not(:disabled) .ui-switch__track {
        border-color: var(--k-text-muted);
        background: var(--k-bg-subtle);
      }
      &[aria-checked='true']:not(:disabled) .ui-switch__track {
        border-color: var(--k-accent-hover);
        background: var(--k-accent-hover);
      }
    }

    &:focus-visible {
      outline: none;

      .ui-switch__track {
        @include mixins.field-ring;
      }
    }

    &:disabled {
      color: var(--k-disabled-text);
      cursor: not-allowed;

      &::after {
        color: var(--k-disabled-text);
      }
      .ui-switch__track {
        border-color: var(--k-disabled-border);
        background: var(--k-disabled-bg);
      }
      .ui-switch__thumb {
        background: var(--k-disabled-text);
      }
      &[aria-checked='true'] .ui-switch__track {
        border-color: var(--k-disabled-fill);
        background: var(--k-disabled-fill);
      }
      &[aria-checked='true'] .ui-switch__thumb {
        background: var(--k-bg-subtle);
      }
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .ui-switch__thumb {
      transition: left var(--k-duration) var(--k-ease);
    }
  }
}
</style>
