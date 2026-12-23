<script setup lang="ts">
defineProps({
  first: repeaterField({ label: { en: 'First list', de: 'Erste Liste' }, fields: { title: textField({ label: { en: 'Title', de: 'Titel' } }) } }),
  second: repeaterField({ label: { en: 'Second list', de: 'Zweite Liste' }, fields: { title: textField({ label: { en: 'Title', de: 'Titel' } }) } }),
})
defineBlock({ label: { en: 'Two lists', de: 'Zwei Listen' }, icon: 'list' })
</script>

<template>
  <section>{{ first?.length }} {{ second?.length }}</section>
</template>
