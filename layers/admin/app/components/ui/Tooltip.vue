<script setup lang="ts">
import { TooltipProvider, TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'reka-ui'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

withDefaults(defineProps<{ side?: 'top' | 'right' | 'bottom' | 'left'; delay?: number; disabled?: boolean }>(), {
  side: 'top',
  delay: 150,
  disabled: false,
})

const { target: portalTarget } = useAdminPortal()
</script>

<template>
  <TooltipProvider :delay-duration="delay" :disabled="disabled">
    <TooltipRoot>
      <TooltipTrigger as-child>
        <slot />
      </TooltipTrigger>
      <TooltipPortal :to="portalTarget">
        <TooltipContent class="ui-tooltip" :side="side" :side-offset="6" :collision-padding="8">
          <slot name="content" />
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-tooltip {
    max-width: 22rem;
    padding: var(--k-space-4) var(--k-space-10);
    background: var(--k-bg-inverse);
    color: var(--k-on-inverse);
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-md);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-md);
    z-index: var(--k-z-toast);

    .ui-kbd {
      border-color: currentcolor;
    }
  }
}
</style>
