<script setup lang="ts">
defineProps<{ label?: string }>()
</script>

<template>
  <div class="ui-stat-strip">
    <ul class="ui-stat-strip__list" :aria-label="label">
      <slot />
    </ul>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-stat-strip {
    flex: 0 0 auto;
    overflow: hidden;
    background: var(--k-bg-surface);

    &__list {
      display: flex;
      flex-wrap: wrap;
      margin: 0 -1px 0 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
