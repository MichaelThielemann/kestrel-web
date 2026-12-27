<script setup lang="ts">
import UiIcon from './Icon.vue'
import type { MenuItem } from './Menu.vue'

defineProps<{ item: MenuItem; selection?: 'single' | 'multiple' | 'toggle' }>()
</script>

<template>
  <span v-if="selection === 'multiple'" class="ui-menu__box" aria-hidden="true"
    ><UiIcon v-if="item.checked" name="check" :size="12"
  /></span>
  <UiIcon v-if="item.icon" :name="item.icon" :size="16" />
  <span class="ui-menu__label"
    >{{ item.label }}<span v-if="item.hint" class="ui-menu__hint">{{ item.hint }}</span></span
  >
  <span v-if="selection === 'single' || selection === 'toggle'" class="ui-menu__tick" aria-hidden="true"
    ><UiIcon v-if="item.checked" name="check" :size="16"
  /></span>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-menu {
    display: flex;
    flex-direction: column;
    --ui-bar-gap: var(--k-line);
    gap: var(--ui-bar-gap);
    min-width: 11rem;
    max-inline-size: min(
      24rem,
      calc(100vw - 2 * var(--k-space-8)),
      var(--reka-context-menu-content-available-width, 100vw),
      var(--reka-dropdown-menu-content-available-width, 100vw)
    );
    overflow-wrap: anywhere;
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }
  .ui-menu [role='group'] {
    display: flex;
    flex-direction: column;
    gap: var(--ui-bar-gap);
  }
  .ui-menu__sep {
    @include mixins.separator-line(horizontal);
    flex: 0 0 auto;
  }
  .ui-menu__tick {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--k-icon-md);
    margin-inline-start: auto;
    color: var(--k-accent);
  }
  .ui-menu__label {
    flex: 1;
    min-inline-size: 0;
  }
  .ui-menu__hint {
    display: block;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    white-space: pre-line;
  }
  .ui-menu__box {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    inline-size: var(--k-icon-md);
    block-size: var(--k-icon-md);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
    color: var(--k-on-accent);
  }
  .ui-menu__item--choice[data-state='checked'] .ui-menu__box {
    border-color: var(--k-accent);
    background: var(--k-accent);
  }
  .ui-menu__item {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    width: 100%;
    min-block-size: var(--k-h-control);
    padding: var(--k-space-4) var(--k-space-8);
    border-radius: var(--k-radius-sm);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-regular);
    cursor: pointer;
    user-select: none;
    &[data-highlighted] {
      background: var(--k-bg-subtle);
    }
    &:active:not([data-disabled]) {
      background: var(--k-bg-active);
    }
    &[data-disabled] {
      color: var(--k-disabled-text);
      cursor: default;
    }
    &--choice[data-state='checked'] {
      font-weight: var(--k-weight-semibold);
    }
    &--danger {
      color: var(--k-danger-text);
      &[data-highlighted] {
        background: var(--k-danger-tint);
      }
      &:active:not([data-disabled]) {
        background: var(--k-danger-tint-active);
      }
      &[data-disabled] {
        color: var(--k-disabled-text);
      }
    }
  }
}
</style>
