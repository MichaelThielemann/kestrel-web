<script setup lang="ts">
defineProps({
  image: mediaField({ accept: "image", required: true }),
  alt: textField({}),
  decorative: booleanField({ label: { en: "Decorative image", de: "Dekoratives Bild" } }),
})
defineBlock({ label: "Image", imageSizes: [{ name: "content", width: 1200 }] })
</script>
<template>
  <KestrelImage v-if="image" :media="image" size="content" :alt="decorative ? '' : (alt?.trim() || null)" />
</template>
