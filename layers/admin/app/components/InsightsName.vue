<script setup lang="ts">
import { wordBreakParts } from '../utils/word-breaks'

const props = defineProps<{ name: string }>()
const parts = computed(() => wordBreakParts(props.name))
</script>

<template>
  <span class="insights-name"
    ><template v-for="(part, i) in parts" :key="i">{{ part }}<wbr /></template
  ></span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .insights-name {
  hyphens: manual;
}

#{$root-where} .insights-name {
  overflow-wrap: break-word;
}
</style>
