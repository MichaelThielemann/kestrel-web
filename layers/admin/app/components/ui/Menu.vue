<script setup lang="ts">
import { ContextMenuRoot, ContextMenuTrigger, ContextMenuPortal, ContextMenuContent, ContextMenuItem } from 'reka-ui'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

export interface MenuItem { label: string; value: string; danger?: boolean; disabled?: boolean }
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
        <ContextMenuItem
          v-for="it in items"
          :key="it.value"
          :disabled="it.disabled"
          class="ui-menu__item"
          :class="{ 'ui-menu__item--danger': it.danger }"
          @select="emit('select', it.value)"
        >{{ it.label }}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-menu {
    min-width: 11rem;
    background: var(--k-bg-surface);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }
  .ui-menu__item {
    display: block;
    width: 100%;
    padding: var(--k-space-4) var(--k-space-8);
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    cursor: pointer;
    user-select: none;
    @include mixins.focus-ring;
    &[data-highlighted] { background: var(--k-bg-subtle); }
    &[data-disabled] { color: var(--k-text-secondary); cursor: default; }
    &--danger { color: var(--k-danger-text); }
  }
}
</style>
