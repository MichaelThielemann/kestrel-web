<script setup lang="ts">
import { computed } from 'vue'
import { MARK_VIEWBOX, markCut, markCuts } from '../../utils/kestrel-mark'

const props = withDefaults(defineProps<{ size?: number; label?: string }>(), { size: 32, label: undefined })

const shapes = computed(() => markCuts[markCut(props.size)])
</script>

<template>
  <svg
    class="ui-mark"
    :width="size"
    :height="size"
    :viewBox="MARK_VIEWBOX"
    :role="label ? 'img' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
  >
    <path
      v-for="(shape, index) in shapes"
      :key="index"
      :d="shape.d"
      :transform="shape.transform"
      :fill-rule="shape.evenOdd ? 'evenodd' : undefined"
      fill="currentColor"
    />
  </svg>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-mark {
    display: block;
    flex: none;
  }
}
</style>
