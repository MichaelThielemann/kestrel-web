<script setup lang="ts">
const nodes = ["setup", "template", "prefetch", "child", "asyncChild"].map((fault) => ({ id: fault, type: "faulty", props: { fault, text: "" } }));
</script>

<template>
  <main><KestrelBlockRenderer :nodes="nodes" editable error-label="Block could not be rendered:" /></main>
</template>
