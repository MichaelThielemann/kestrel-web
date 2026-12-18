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
    padding: var(--k-space-6) var(--k-space-8);
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    z-index: var(--k-z-toast);
  }
}
</style>
