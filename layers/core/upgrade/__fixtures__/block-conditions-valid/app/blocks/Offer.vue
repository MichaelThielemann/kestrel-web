<script setup lang="ts">
defineProps({
  kind: textField({ label: { en: 'Kind', de: 'Art' } }),
  price: textField({ required: true, label: { en: 'Price', de: 'Preis' }, condition: { or: [{ field: 'kind', is: 'shop' }, { not: { field: 'kind', op: { regexp: '^free-' } } }] } }),
  code: textField({ label: { en: 'Code', de: 'Code' }, condition: { field: 'kind', op: { regexp: '^a-b\\/c$' } } }),
})
defineBlock({ label: 'Offer' })
</script>

<template>
  <section />
</template>
