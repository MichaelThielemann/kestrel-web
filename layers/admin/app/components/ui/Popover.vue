<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { computed, shallowRef, useTemplateRef, watch, type ComponentPublicInstance } from 'vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { elementOf } from '../../utils/element-of'

const props = withDefaults(
  defineProps<{
    side?: 'top' | 'right' | 'bottom' | 'left'
    align?: 'start' | 'center' | 'end'
    label?: string
    tooltip?: string
    anchor?: HTMLElement
  }>(),
  {
    side: 'bottom',
    align: 'end',
    label: undefined,
    tooltip: undefined,
    anchor: undefined,
  },
)

const emit = defineEmits<{ openAutoFocus: [event: Event]; closeAutoFocus: [event: Event] }>()
const open = defineModel<boolean>('open', { default: false })
const { target: portalTarget } = useAdminPortal()
const trigger = useTemplateRef<ComponentPublicInstance>('trigger')
const content = shallowRef<HTMLElement | null>(null)
const more = useMoreBelow(content)
watch(open, (value) => {
  if (!value) content.value = null
})
function onOpenAutoFocus(event: Event) {
  const opened = event.target
  if (opened instanceof HTMLElement)
    content.value = opened.matches('.ui-popover') ? opened : opened.querySelector<HTMLElement>('.ui-popover')
  emit('openAutoFocus', event)
}
const reference = computed(
  () => props.anchor ?? (props.tooltip === undefined ? undefined : (elementOf(trigger.value) ?? undefined)),
)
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
      <PopoverContent
        class="ui-popover u-stack"
        :data-more="more || undefined"
        :class="{ 'ui-popover--anchored': anchor }"
        :aria-label="label"
        :reference="reference"
        :side="side"
        :align="align"
        :side-offset="POPUP_GAP"
        :collision-padding="8"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="emit('closeAutoFocus', $event)"
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;
@use '../../assets/scss/scroll-fade' as fade;

#{$root} {
  .ui-popover {
    min-width: 16rem;
    max-width: min(24rem, calc(100vw - 2 * var(--k-space-10)), var(--reka-popover-content-available-width, 100vw));
    max-block-size: var(--reka-popover-content-available-height, 100vh);
    overflow-y: auto;
    overflow-wrap: anywhere;
    padding: var(--k-space-8);
    background-color: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    z-index: var(--k-z-popover);

    @include fade.scroll-fade($gap: var(--k-space-8), $end: var(--k-space-8));

    &--anchored {
      box-sizing: border-box;
      inline-size: max(var(--reka-popper-anchor-width), 16rem);
      max-width: var(--reka-popover-content-available-width, 100vw);
    }
  }
}
</style>
