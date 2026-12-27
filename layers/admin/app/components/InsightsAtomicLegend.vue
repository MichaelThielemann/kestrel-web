<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
</script>

<template>
  <p class="insights-pipelines__legend">
    <span class="insights-chip-group insights-pipelines__swatch" aria-hidden="true" />{{
      t('insights.pipelines.atomicLegend')
    }}
  </p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-pipelines__legend {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-6);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .insights-pipelines__swatch {
    flex: none;
    inline-size: var(--k-space-20);
    block-size: var(--k-space-12);
    padding: 0;
  }
}
</style>
