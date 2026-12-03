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
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    padding: var(--space-1);
    z-index: var(--z-popover);
  }
  .ui-menu__item {
    display: block;
    width: 100%;
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    cursor: pointer;
    user-select: none;
    @include mixins.focus-ring;
    &[data-highlighted] { background: var(--color-hover); }
    &[data-disabled] { color: var(--color-text-muted); cursor: default; }
    &--danger { color: var(--color-danger); }
  }
}
</style>
