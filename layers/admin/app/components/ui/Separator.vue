<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(defineProps<{ orientation?: 'vertical' | 'horizontal'; size?: 'md' | 'sm'; semantic?: boolean }>(), {
  orientation: 'vertical',
  size: 'md',
  semantic: false,
})

const line = ref<HTMLElement | null>(null)
const dangling = ref(false)
let mutations: MutationObserver | null = null
let resizes: ResizeObserver | null = null

function takesRoom(node: Element): boolean {
  const style = getComputedStyle(node)
  if (style.display === 'none' || style.position === 'absolute' || style.position === 'fixed') return false
  return style.display !== 'contents' || Array.from(node.children).some(takesRoom)
}

function hasNeighbour(side: 'previousElementSibling' | 'nextElementSibling'): boolean {
  for (let node = line.value?.[side]; node; node = node[side]) {
    if (node.classList.contains('ui-separator')) {
      if (side === 'previousElementSibling') return false
    } else if (takesRoom(node)) {
      return true
    }
  }
  return false
}

function update() {
  dangling.value = !hasNeighbour('previousElementSibling') || !hasNeighbour('nextElementSibling')
}

onMounted(() => {
  const bar = line.value?.parentElement
  if (!bar || props.orientation === 'horizontal') return
  update()
  mutations = new MutationObserver(update)
  mutations.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
  if (typeof ResizeObserver === 'undefined') return
  resizes = new ResizeObserver(update)
  resizes.observe(bar)
})

onUnmounted(() => {
  mutations?.disconnect()
  resizes?.disconnect()
  mutations = null
  resizes = null
})
</script>

<template>
  <span
    ref="line"
    class="ui-separator"
    :class="[`ui-separator--${orientation}`, `ui-separator--${size}`]"
    :role="semantic ? 'separator' : undefined"
    :aria-orientation="semantic ? orientation : undefined"
    :aria-hidden="semantic ? undefined : 'true'"
    :data-dangling="dangling || undefined"
  />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .ui-separator {
  display: block;
  flex: 0 0 auto;

  &--md {
    --ui-separator-length: 20px;
    --ui-separator-space: var(--k-space-8);
  }
  &--sm {
    --ui-separator-length: 18px;
    --ui-separator-space: var(--k-space-6);
  }

  &--vertical {
    @include mixins.separator-line(vertical);
    align-self: center;
    block-size: var(--ui-separator-length);
    margin-inline: calc(var(--ui-separator-space) - var(--ui-bar-gap, 0px));
  }
  &--horizontal {
    @include mixins.separator-line(horizontal);
    align-self: stretch;
  }

  &[data-dangling] {
    display: none;
  }
}
</style>
