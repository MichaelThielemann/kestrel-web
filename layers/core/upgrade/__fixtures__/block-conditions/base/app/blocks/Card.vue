<script setup lang="ts">
defineProps({
  kind: textField({ label: { en: 'Kind', de: 'Art' } }),
  badge: textField({ label: { en: 'Badge', de: 'Plakette' }, condition: { field: 'kind', op: { regexp: '\\/\\-' } } }),
})
defineBlock({ label: 'Card' })
</script>

<template>
  <article />
</template>
