<script setup lang="ts">
import { useSanitizedHtml } from '../composables/useSanitizedHtml'

const props = defineProps<{
  html: string | null | undefined
}>()

const { data: sanitized } = await useSanitizedHtml(() => props.html ?? '')
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div v-html="sanitized" />
</template>
