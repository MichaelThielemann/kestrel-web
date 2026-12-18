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
    max-width: min(24rem, calc(100vw - 2 * var(--k-space-10)), var(--reka-popover-content-available-width, 100vw));
    overflow-wrap: anywhere;
    padding: var(--k-space-8);
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    z-index: var(--k-z-popover);
  }
  .ui-popover__arrow {
    fill: var(--k-bg-surface);
    stroke: var(--k-border-strong);
  }
}
</style>
