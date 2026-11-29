<script setup lang="ts">
const props = defineProps<{
  html: string | null | undefined
}>()

const { data: sanitized } = await useSanitizedHtml(() => props.html ?? '')
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div v-html="sanitized" />
</template>
