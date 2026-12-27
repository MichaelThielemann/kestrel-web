<script setup lang="ts">
defineProps<{ spec: string; module: string; highlight?: boolean; showModule?: boolean }>()
</script>

<template>
  <KestrelUiBadge
    variant="outline"
    :tone="highlight ? 'accent' : 'neutral'"
    wrap
    class="insights-chip insights-step-chip"
  >
    <span :class="{ 'insights-step-chip__stacked': showModule }">
      <KestrelInsightsName :name="spec" />
      <span v-if="showModule" class="insights-step-chip__module">{{ module }}</span>
      <span v-else class="insights-step-chip__sr"> ({{ module }})</span>
    </span>
  </KestrelUiBadge>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-step-chip__sr {
    @include mixins.sr-only;
  }

  .insights-step-chip__stacked {
    display: inline-flex;
    flex-direction: column;
  }

  .insights-step-chip__module {
    color: var(--k-text-muted);
  }
}
</style>
