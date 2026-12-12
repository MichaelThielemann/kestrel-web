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
    gap: var(--space-2);
    min-block-size: var(--control-height);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-text);

    &--empty {
      color: var(--color-text-muted);
    }
  }
  .ui-value-chips__item {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;

    > .ui-badge {
      min-inline-size: 0;
      max-inline-size: 100%;
      flex-shrink: 1;
    }
  }
  .ui-value-chips__text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
