<script setup lang="ts">
defineProps({ text: field('trimmedText', { label: { en: 'Trimmed text', de: 'Gekürzter Text' } }) })
defineBlock({ label: { en: 'Trimmed text', de: 'Gekürzter Text' }, icon: 'text' })
</script>

<template>
  <p>{{ text }}</p>
</template>
