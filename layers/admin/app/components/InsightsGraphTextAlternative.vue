<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  modules: { id: string; label: string; incoming: string[]; outgoing: string[] }[]
}>()

const { t } = useT()
</script>

<template>
  <ul class="insights-graph-text" :aria-label="t('insights.graph.moduleAndConnections')">
    <li v-for="module in modules" :key="module.id">
      <strong class="insights-graph-text__name">{{ module.label }}</strong>
      <div>{{ t('insights.graph.incoming') }}: {{ module.incoming.join('; ') || t('insights.graph.noEdges') }}</div>
      <div>{{ t('insights.graph.outgoing') }}: {{ module.outgoing.join('; ') || t('insights.graph.noEdges') }}</div>
    </li>
  </ul>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-text {
    list-style: none;
    margin: var(--k-space-6) 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);

    &__name {
      display: block;
      color: var(--k-text);
      font-weight: var(--k-weight-medium);
    }
  }
}
</style>
