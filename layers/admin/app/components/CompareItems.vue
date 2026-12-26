<script setup lang="ts">
import type { ConflictItemPair } from '../utils/conflict-values'

defineProps<{ items: readonly ConflictItemPair[]; storedLabel: string; mineLabel: string }>()
</script>

<template>
  <ul class="compare-items" role="list">
    <li v-for="item in items" :key="item.label">
      <p class="compare-items__label">{{ item.label }}</p>
      <KestrelUiFactList class="compare-items__values" labels="secondary">
        <dt>{{ storedLabel }}</dt>
        <dd>{{ item.stored }}</dd>
        <dt>{{ mineLabel }}</dt>
        <dd>{{ item.mine }}</dd>
      </KestrelUiFactList>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.compare-items {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin: 0;
  padding: 0 0 0 var(--k-space-10);
  border-inline-start: var(--k-line) solid var(--k-border);
  list-style: none;

  dd {
    white-space: pre-line;
  }
}
.compare-items__label {
  margin: 0 0 var(--k-space-2);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-medium);
  color: var(--k-text-secondary);
}
</style>
