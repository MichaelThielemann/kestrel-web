<script setup lang="ts">
const props = defineProps<{ path: string }>()

const parts = computed(() => {
  const split = props.path.split(/(?<=\/)/)
  return split[0] === '/' && split.length > 1 ? [`/${split[1]}`, ...split.slice(2)] : split
})
</script>

<template>
  <template v-for="(part, i) in parts" :key="i">{{ part }}<wbr v-if="i < parts.length - 1" /></template>
</template>
