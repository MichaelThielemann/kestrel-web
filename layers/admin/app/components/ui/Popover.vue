<script setup lang="ts">
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent, PopoverArrow } from 'reka-ui'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

withDefaults(defineProps<{ side?: 'top' | 'right' | 'bottom' | 'left'; align?: 'start' | 'center' | 'end' }>(), {
  side: 'bottom',
  align: 'end',
})

const open = defineModel<boolean>('open', { default: false })
const { target: portalTarget } = useAdminPortal()
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal :to="portalTarget">
      <PopoverContent class="ui-popover u-stack" :side="side" :align="align" :side-offset="6" :collision-padding="8">
        <slot />
        <PopoverArrow class="ui-popover__arrow" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-popover {
    min-width: 16rem;
    max-width: min(24rem, calc(100vw - 2 * var(--space-4)), var(--reka-popover-content-available-width, 100vw));
    overflow-wrap: anywhere;
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    z-index: var(--z-popover);

    &:focus-visible {
      outline: none;
    }
  }
  .ui-popover__arrow {
    fill: var(--color-surface);
  }
}
</style>
