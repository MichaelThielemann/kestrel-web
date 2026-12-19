<script setup lang="ts">
defineProps({
  kind: textField({ label: { en: 'Kind', de: 'Art' } }),
  code: textField({ label: { en: 'Code', de: 'Code' }, condition: { field: 'kind', op: { regexp: '^a\\-b$' } } }),
  price: textField({ required: true, label: { en: 'Price', de: 'Preis' }, condition: { field: 'kind', op: { gt: 'm' } } }),
  rows: repeaterField({
    label: { en: 'Rows', de: 'Zeilen' },
    fields: { note: textField({ label: { en: 'Note', de: 'Notiz' }, condition: { field: './kind', op: { regexp: '\\-' } } }) },
  }),
  sku: textField({ required: true, label: { en: 'SKU', de: 'Artikelnummer' }, condition: { field: 'kind', is: 'shop' } }),
  plain: textField({ label: { en: 'Plain', de: 'Schlicht' }, condition: { field: 'kind', op: { regexp: '^a-b$' } } }),
})
defineBlock({ label: 'Teaser' })
</script>

<template>
  <section />
</template>
