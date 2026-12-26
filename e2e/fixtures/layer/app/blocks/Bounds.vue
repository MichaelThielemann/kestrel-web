<script setup lang="ts">
defineProps({
  line: textField({ label: { en: 'One line', de: 'Eine Zeile' }, maxLength: 10 }),
  lines: textField({ label: { en: 'Several lines', de: 'Mehrere Zeilen' }, multiline: true, maxLength: 10 }),
  price: numberField({ label: { en: 'Price', de: 'Preis' }, decimals: 2 }),
  files: mediaField({ label: { en: 'Files', de: 'Dateien' }, accept: 'any', multiple: true, min: 2, max: 3 }),
  picks: choiceField({ label: { en: 'Options', de: 'Optionen' }, choices: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }, { value: 'd', label: 'D' }], multiple: true, min: 2, max: 3 }),
  pages: relationField({ label: { en: 'Pages', de: 'Seiten' }, collection: 'pages', many: true, min: 2, max: 3 }),
  rows: repeaterField({ label: { en: 'Rows', de: 'Zeilen' }, min: 2, max: 3, fields: { title: textField({ label: { en: 'Title', de: 'Titel' }, maxLength: 10 }) } }),
  marks: repeaterField({ label: { en: 'Marks', de: 'Kennzeichen' }, fields: { mark: textField({ label: { en: 'Mark', de: 'Kennung' }, maxLength: 6, rules: [{ pattern: '^[A-Z]{2}$', description: { en: 'Two capital letters', de: 'Zwei Großbuchstaben' } }] }) } }),
  contact: textField({ label: { en: 'Contact', de: 'Kontakt' }, rules: ['noEmptyContent', 'email'] }),
  code: textField({ label: { en: 'Code', de: 'Kennung' }, maxLength: 6, rules: [{ pattern: '^[A-Z]{2}\\d{4}$', description: { en: 'Two capital letters and four digits', de: 'Zwei Großbuchstaben und vier Ziffern' } }] }),
  extra: textField({ label: { en: 'Extra', de: 'Zusatz' }, condition: { field: 'code', op: { regexp: '^AB' } } }),
})
defineBlock({ label: { en: 'Bounded fields', de: 'Begrenzte Felder' }, icon: 'list' })
</script>

<template>
  <section>{{ line }}</section>
</template>
