<script setup lang="ts">
import { computed } from 'vue'
import { MARK_VIEWBOX, markCut, markCuts } from '../../utils/kestrel-mark'

const props = withDefaults(defineProps<{ size?: number; label?: string }>(), { size: 32, label: undefined })

const body = computed(() => markCuts[markCut(props.size)])
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- constant markup from kestrel-mark.ts, never user input -->
  <svg v-html="body"
    class="ui-mark"
    :width="size"
    :height="size"
    :viewBox="MARK_VIEWBOX"
    :role="label ? 'img' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
  />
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
