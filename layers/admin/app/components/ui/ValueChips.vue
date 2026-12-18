<script setup lang="ts">
import UiBadge from './Badge.vue'

defineProps<{ labels: string[] }>()
</script>

<template>
  <ul v-if="labels.length" class="ui-value-chips">
    <li v-for="label in labels" :key="label" class="ui-value-chips__item"><UiBadge :title="label"><span class="ui-value-chips__text">{{ label }}</span></UiBadge></li>
  </ul>
  <p v-else class="ui-value-chips ui-value-chips--empty">—</p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-value-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: center;
    gap: var(--k-space-4);
    min-block-size: var(--k-h-control);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--k-text);

    &--empty {
      color: var(--k-text-muted);
    }
  }
  .ui-value-chips__item {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;

    > .ui-badge[data-variant] {
      min-inline-size: 0;
      max-inline-size: 100%;
      flex-shrink: 1;
      min-block-size: var(--k-h-target-min);
      padding-inline: var(--k-space-8);
      border: 0;
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-subtle);
      color: var(--k-text);
      font-size: var(--k-text-md);
      font-weight: var(--k-weight-regular);
      line-height: var(--k-leading-md);
    }
  }
  .ui-value-chips__text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
