<script setup lang="ts">
import { breakIdParts } from '#kestrel-admin/utils/break-parts'

defineProps<{ value: string }>()
</script>

<template>
  <code class="replication-code"><template v-for="(part, n) in breakIdParts(String(value))" :key="n">{{ part }}<wbr></template></code>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .replication-code {
    font-family: var(--k-font-mono);
    overflow-wrap: anywhere;
  }
}
</style>
