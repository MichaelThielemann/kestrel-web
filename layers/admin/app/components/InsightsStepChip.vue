<script setup lang="ts">
defineProps<{ spec: string; module: string; highlight?: boolean }>()
</script>

<template>
  <KestrelUiTooltip touch>
    <span class="insights-chip insights-step-chip" :class="{ 'insights-chip--highlight': highlight }" tabindex="0"><KestrelInsightsName :name="spec" /></span>
    <template #content>{{ module }}</template>
  </KestrelUiTooltip>
</template>
