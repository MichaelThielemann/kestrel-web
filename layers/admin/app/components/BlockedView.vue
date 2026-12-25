<script setup lang="ts">
import type { IconName } from '../utils/icons'

withDefaults(defineProps<{ title: string, icon?: IconName }>(), { icon: 'lock' })
</script>

<template>
  <KestrelUiEmptyState class="blocked-view" :icon="icon" :title="title">
    <template v-if="$slots.action" #action><slot name="action" /></template>
  </KestrelUiEmptyState>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .blocked-view {
    margin: var(--k-space-16);
    padding-block: var(--k-space-24);
  }
}
</style>
