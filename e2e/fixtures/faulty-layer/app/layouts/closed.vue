<script setup lang="ts">
throw createError({ statusCode: 503, message: "the menu service is closed" });
</script>

<template>
  <div><slot /></div>
</template>
