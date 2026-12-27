<script setup lang="ts">
import { stripBrokenPageLinks } from '../utils/richtext-broken-links'
import { useSanitizedHtml } from '../composables/useSanitizedHtml'

const props = defineProps<{
  html: string | null | undefined
}>()

const { data: sanitized } = await useSanitizedHtml(() =>
  typeof props.html === 'string' ? stripBrokenPageLinks(props.html) : '',
)
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div v-html="sanitized" />
</template>
