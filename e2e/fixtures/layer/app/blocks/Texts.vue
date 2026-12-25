<script setup lang="ts">
defineProps({
  first: richtextField({ label: { en: 'First text', de: 'Erster Text' } }),
  second: richtextField({ label: { en: 'Second text', de: 'Zweiter Text' } }),
  short: richtextField({ label: { en: 'Short text', de: 'Kurzer Text' }, required: true, headings: [2], formats: ['bold'] }),
  rows: repeaterField({ label: { en: 'Rows', de: 'Zeilen' }, fields: { text: richtextField({ label: { en: 'Text', de: 'Zeilentext' } }) } }),
})
defineBlock({ label: { en: 'Several texts', de: 'Mehrere Texte' }, icon: 'list' })
</script>

<template>
  <section><KestrelRichtext :html="first ?? ''" /></section>
</template>
