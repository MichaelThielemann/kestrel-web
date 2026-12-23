<script setup lang="ts">
const broken: { deep?: { text: string } } = {};
</script>

<template>
  <div>
    <header>{{ broken.deep!.text }}</header>
    <main id="site-main"><slot /></main>
  </div>
</template>
