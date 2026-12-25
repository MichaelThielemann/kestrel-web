<script setup lang="ts">
import type { IconName } from '../utils/icons'

withDefaults(defineProps<{ title: string, icon?: IconName }>(), { icon: 'lock' })
</script>

<template>
  <div class="blocked-view">
    <KestrelUiEmptyState :icon="icon" :title="title">
      <template v-if="$slots.action" #action><slot name="action" /></template>
    </KestrelUiEmptyState>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .blocked-view {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    padding: var(--k-space-8);
    background: var(--k-bg-surface);

    > .ui-empty {
      margin: 0;
      padding-block: var(--k-space-24);
    }
  }
}
</style>
