<script setup lang="ts">
import { ContextMenuRoot, ContextMenuTrigger, ContextMenuPortal, ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from 'reka-ui'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

/** One entry of a menu; `separatorBefore` draws a rule above it to set it apart from the entries before. */
export interface MenuItem { label: string; value: string; danger?: boolean; disabled?: boolean; separatorBefore?: boolean }
defineProps<{ items: MenuItem[] }>()
const emit = defineEmits<{ select: [string] }>()
const { target: portalTarget } = useAdminPortal()
</script>

<template>
  <ContextMenuRoot>
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal :to="portalTarget">
      <ContextMenuContent class="ui-menu" :collision-padding="8">
        <template v-for="it in items" :key="it.value">
          <ContextMenuSeparator v-if="it.separatorBefore" class="ui-menu__sep" />
          <ContextMenuItem
            :disabled="it.disabled"
            class="ui-menu__item"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="emit('select', it.value)"
          >{{ it.label }}</ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-menu {
    display: flex;
    flex-direction: column;
    gap: var(--k-line);
    min-width: 11rem;
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }
  .ui-menu__sep {
    flex: 0 0 auto;
    block-size: var(--k-line);
    margin-block: var(--k-space-2);
    background: var(--k-border);
  }
  .ui-menu__tick {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--k-icon-md);
    margin-inline-start: auto;
  }
  .ui-menu__item {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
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
    &[data-highlighted] { background: var(--k-bg-subtle); }
    &:active:not([data-disabled]) { background: var(--k-bg-active); }
    &[data-disabled] { color: var(--k-disabled-text); cursor: default; }
    &--choice {
      gap: var(--k-space-8);

      &[data-state='checked'] {
        font-weight: var(--k-weight-semibold);
      }
    }
    &--danger {
      color: var(--k-danger-text);
      &[data-highlighted] { background: var(--k-danger-tint); }
      &:active:not([data-disabled]) { background: var(--k-danger-tint-active); }
      &[data-disabled] { color: var(--k-disabled-text); }
    }
  }
}
</style>
