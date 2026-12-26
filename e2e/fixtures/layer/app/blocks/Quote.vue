<script setup lang="ts">
defineProps({
  text: textField({ label: { en: 'Quote', de: 'Wortlaut' } }),
})
defineBlock({ label: { en: 'Pull quote', de: 'Zitat' }, icon: 'quote', tags: ['quotes'], offered: false })
</script>

<template>
  <blockquote>{{ text }}</blockquote>
</template>
