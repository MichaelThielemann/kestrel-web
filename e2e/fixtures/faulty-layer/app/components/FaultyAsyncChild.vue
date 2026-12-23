<script setup lang="ts">
await Promise.reject(new Error("fault async setup"));
</script>

<template>
  <p>never</p>
</template>
