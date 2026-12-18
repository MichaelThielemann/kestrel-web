<script setup lang="ts">
defineProps<{ title?: string }>()
</script>

<template>
  <header class="admin-bar">
    <slot name="title">
      <h1 v-if="title" class="admin-bar__title">{{ title }}</h1>
    </slot>
    <div v-if="$slots.tabs" class="admin-bar__tabs">
      <slot name="tabs" />
    </div>
    <div v-if="$slots.default" class="admin-bar__actions">
      <slot />
    </div>
  </header>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-bar {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    flex: 0 0 auto;
    min-width: 0;
    height: var(--k-h-bar);
    padding: 0 var(--k-space-8) 0 var(--k-space-12);
    border-bottom: 1px solid var(--k-border);
    background: var(--k-bg-surface);

    &__title {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__tabs {
      display: flex;
      align-self: stretch;
      min-width: 0;
    }

    &__actions {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      margin-inline-start: auto;
    }
  }
}
</style>
