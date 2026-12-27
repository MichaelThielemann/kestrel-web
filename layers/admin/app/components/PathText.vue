<script setup lang="ts">
defineProps<{ path: string }>()

const partsOf = (path: string): string[] => path.split(/(?<=[^/:]\/)/)
</script>

<template>
  <span class="path-text"
    ><template v-for="(part, n) in partsOf(path)" :key="n"
      ><span class="path-text__part">{{ part }}</span
      ><wbr /></template
  ></span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .path-text {
    hyphens: manual;
  }

  .path-text__part {
    display: inline-block;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
}
</style>
