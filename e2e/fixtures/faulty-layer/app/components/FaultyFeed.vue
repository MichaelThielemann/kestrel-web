<script setup lang="ts">
const props = defineProps<{ passOn?: boolean }>();
const { error } = await useFetch("http://127.0.0.1:65099/internal-feed?key=SECRETKEY");
if (props.passOn && error.value) throw error.value;
</script>

<template>
  <p>FEED-{{ error ? "closed" : "open" }}</p>
</template>
