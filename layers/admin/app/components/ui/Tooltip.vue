<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { TooltipProvider, TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'reka-ui'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

const props = withDefaults(
  defineProps<{
    side?: 'top' | 'right' | 'bottom' | 'left'
    align?: 'start' | 'center' | 'end'
    delay?: number
    disabled?: boolean
    touch?: boolean
    keepOpen?: boolean
    when?: () => boolean
  }>(),
  {
    side: 'top',
    align: 'center',
    delay: 150,
    disabled: false,
    touch: false,
    keepOpen: false,
    when: undefined,
  },
)

const { target: portalTarget } = useAdminPortal()
const open = ref(false)
let touched = false
let openAtDown = false
let openTimer: ReturnType<typeof setTimeout> | null = null

function setOpen(value: boolean) {
  open.value = value && (props.when?.() ?? true)
}
watch(
  () => props.disabled,
  (off) => {
    if (off) open.value = false
  },
)

function onPointerdown(event: PointerEvent) {
  touched = event.pointerType === 'touch' || event.pointerType === 'pen'
  openAtDown = open.value
}

function onClick() {
  if (!props.touch || props.disabled || !touched) return
  const reopen = props.keepOpen || !openAtDown
  if (openTimer) clearTimeout(openTimer)
  openTimer = setTimeout(() => {
    openTimer = null
    setOpen(reopen)
  }, 0)
}

function onPointerup(event: PointerEvent) {
  if (event.currentTarget instanceof Element && event.currentTarget.getAttribute('aria-disabled') === 'true') onClick()
}

onUnmounted(() => {
  if (openTimer) clearTimeout(openTimer)
  openTimer = null
})
</script>

<template>
  <TooltipProvider :delay-duration="delay" :disabled="disabled" ignore-non-keyboard-focus>
    <TooltipRoot :open="open" :disable-closing-trigger="keepOpen" @update:open="setOpen">
      <TooltipTrigger as-child @pointerdown="onPointerdown" @pointerup="onPointerup" @click="onClick">
        <slot />
      </TooltipTrigger>
      <TooltipPortal :to="portalTarget">
        <TooltipContent class="ui-tooltip" :side="side" :align="align" :side-offset="6" :collision-padding="8">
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
    max-width: min(22rem, calc(100vw - 2 * var(--k-space-8)));
    padding: var(--k-space-4) var(--k-space-10);
    border: var(--k-line) solid transparent;
    background: var(--k-bg-inverse);
    color: var(--k-on-inverse);
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-md);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-md);
    white-space: pre-line;
    z-index: var(--k-z-toast);
  }
}
</style>
