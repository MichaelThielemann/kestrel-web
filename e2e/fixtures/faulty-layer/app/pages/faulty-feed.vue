<script setup lang="ts">
const passOn = useRoute().query.fail === "1";
</script>

<template>
  <main><FaultyFeed :pass-on="passOn" /></main>
</template>
