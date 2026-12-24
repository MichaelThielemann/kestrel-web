<script setup lang="ts">
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { useTemplateRef, type ComponentPublicInstance } from 'vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

withDefaults(defineProps<{ side?: 'top' | 'right' | 'bottom' | 'left'; align?: 'start' | 'center' | 'end'; label?: string; tooltip?: string }>(), {
  side: 'bottom',
  align: 'end',
  label: undefined,
  tooltip: undefined,
})

const emit = defineEmits<{ openAutoFocus: [event: Event]; closeAutoFocus: [event: Event] }>()
const open = defineModel<boolean>('open', { default: false })
const { target: portalTarget } = useAdminPortal()
const trigger = useTemplateRef<ComponentPublicInstance>('trigger')
</script>

<template>
  <PopoverRoot v-model:open="open">
    <KestrelUiTooltip v-if="tooltip !== undefined" side="bottom" :disabled="!tooltip || open">
      <PopoverTrigger ref="trigger" as-child>
        <slot name="trigger" />
      </PopoverTrigger>
      <template #content>{{ tooltip }}</template>
    </KestrelUiTooltip>
    <PopoverTrigger v-else as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal :to="portalTarget">
      <PopoverContent class="ui-popover u-stack" :aria-label="label" :reference="tooltip === undefined ? undefined : trigger?.$el" :side="side" :align="align" :side-offset="6" :collision-padding="8" @open-auto-focus="emit('openAutoFocus', $event)" @close-auto-focus="emit('closeAutoFocus', $event)">
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-popover {
    min-width: 16rem;
    max-width: min(24rem, calc(100vw - 2 * var(--k-space-10)), var(--reka-popover-content-available-width, 100vw));
    max-block-size: var(--reka-popover-content-available-height, 100vh);
    overflow-y: auto;
    overflow-wrap: anywhere;
    padding: var(--k-space-8);
    @include mixins.scroll-shadow;
    background-color: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    z-index: var(--k-z-popover);
  }
}
</style>
