<script setup lang="ts">
import { computed } from 'vue'
import { MARK_TILT, MARK_VIEWBOX, markCut, markCuts } from '../../utils/kestrel-mark'

const props = withDefaults(defineProps<{ size?: number; label?: string; busy?: boolean }>(), {
  size: 32,
  label: undefined,
  busy: false,
})

const shapes = computed(() => markCuts[markCut(props.size)])
</script>

<template>
  <svg
    class="ui-mark"
    :class="{ 'ui-mark--busy': busy }"
    :width="size"
    :height="size"
    :viewBox="MARK_VIEWBOX"
    :role="label ? 'img' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
  >
    <g :transform="MARK_TILT">
      <template v-for="(shape, index) in shapes" :key="index">
        <g v-if="shape.part" :class="shape.part === 'wing-right' ? 'ui-mark__wing-right' : 'ui-mark__wing-left'">
          <path :d="shape.d" fill="currentColor" />
        </g>
        <path
          v-else
          :d="shape.d"
          :transform="shape.transform"
          :fill-rule="shape.evenOdd ? 'evenodd' : undefined"
          fill="currentColor"
        />
      </template>
    </g>
  </svg>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-mark {
    display: block;
    flex: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ui-mark--busy {
      .ui-mark__wing-right,
      .ui-mark__wing-left {
        transform-box: fill-box;
        animation-duration: 400ms;
        animation-timing-function: ease-in-out;
        animation-iteration-count: infinite;
      }
      .ui-mark__wing-right {
        transform-origin: 0% 72%;
        animation-name: ui-mark-flap-right;
      }
      .ui-mark__wing-left {
        transform-origin: 100% 72%;
        animation-name: ui-mark-flap-left;
      }
    }
  }
}

@keyframes ui-mark-flap-right {
  0%,
  100% {
    transform: rotate(-7deg) scaleY(1);
  }
  50% {
    transform: rotate(8deg) scaleY(0.84);
  }
}

@keyframes ui-mark-flap-left {
  0%,
  100% {
    transform: rotate(7deg) scaleY(1);
  }
  50% {
    transform: rotate(-8deg) scaleY(0.84);
  }
}
</style>
