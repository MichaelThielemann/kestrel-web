<script setup lang="ts">
defineProps({
  line: textField({ label: { en: 'One line', de: 'Eine Zeile' }, maxLength: 10 }),
  lines: textField({ label: { en: 'Several lines', de: 'Mehrere Zeilen' }, multiline: true, maxLength: 10 }),
  price: numberField({ label: { en: 'Price', de: 'Preis' }, decimals: 2 }),
  files: mediaField({ label: { en: 'Files', de: 'Dateien' }, accept: 'any', multiple: true, min: 2, max: 3 }),
  picks: choiceField({ label: { en: 'Options', de: 'Optionen' }, choices: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }, { value: 'd', label: 'D' }], multiple: true, min: 2, max: 3 }),
  pages: relationField({ label: { en: 'Pages', de: 'Seiten' }, collection: 'pages', many: true, min: 2, max: 3 }),
  rows: repeaterField({ label: { en: 'Rows', de: 'Zeilen' }, min: 2, max: 3, fields: { title: textField({ label: { en: 'Title', de: 'Titel' }, maxLength: 10 }) } }),
})
defineBlock({ label: { en: 'Bounded fields', de: 'Begrenzte Felder' }, icon: 'list' })
</script>

<template>
  <section>{{ line }}</section>
</template>
