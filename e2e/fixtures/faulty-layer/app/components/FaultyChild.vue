<script setup lang="ts">
const broken: { deep?: { text: string } } = {};
</script>

<template>
  <p>{{ broken.deep!.text }}</p>
</template>
