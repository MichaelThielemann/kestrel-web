<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{ orientation?: 'vertical' | 'horizontal'; size?: 'md' | 'sm'; semantic?: boolean; always?: boolean }>(),
  {
    orientation: 'vertical',
    size: 'md',
    semantic: false,
    always: false,
  },
)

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
  if (!bar || props.orientation === 'horizontal' || props.always) return
  update()
  mutations = new MutationObserver(update)
  mutations.observe(bar, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden'],
  })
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
  <span v-if="$slots.default" class="ui-separator-group" :class="`ui-separator-group--${size}`"><slot /></span>
  <span
    v-else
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

#{$root} .ui-separator-group {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-bar-gap);
  min-inline-size: 0;

  &::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: calc(-1 * (var(--ui-separator-space) + var(--k-line)));
    margin-block: auto;
    @include mixins.separator-line(vertical);
  }

  &--md {
    --ui-separator-space: var(--k-space-8);

    &::before {
      block-size: 20px;
    }
  }

  &--sm {
    --ui-separator-space: var(--k-space-6);

    &::before {
      block-size: 18px;
    }
  }
}

@each $size, $space in (md: var(--k-space-8), sm: var(--k-space-6)) {
  #{$root} :has(> .ui-separator-group.ui-separator-group--#{$size}) {
    column-gap: calc(2 * #{$space} + var(--k-line));
    clip-path: inset(calc(-1 * var(--k-space-4)));
  }
}
</style>
