<script setup lang="ts">
defineProps<{ spec: string; module: string; highlight?: boolean; showModule?: boolean }>()
</script>

<template>
  <span class="insights-chip insights-step-chip" :class="{ 'insights-chip--highlight': highlight, 'insights-step-chip--module': showModule }">
    <KestrelInsightsName :name="spec" />
    <span v-if="showModule" class="insights-step-chip__module">{{ module }}</span>
    <span v-else class="insights-step-chip__sr"> ({{ module }})</span>
  </span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-step-chip__sr {
    @include mixins.sr-only;
  }

  .insights-step-chip--module {
    display: inline-flex;
    flex-direction: column;
  }

  .insights-step-chip__module {
    color: var(--k-text-muted);
  }
}
</style>
