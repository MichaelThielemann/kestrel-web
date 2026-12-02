<script setup lang="ts">
import UiBadge from './Badge.vue'

defineProps<{ labels: string[] }>()
</script>

<template>
  <ul v-if="labels.length" class="ui-value-chips">
    <li v-for="label in labels" :key="label"><UiBadge>{{ label }}</UiBadge></li>
  </ul>
  <p v-else class="ui-value-chips ui-value-chips--empty">—</p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-value-chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-text);

    &--empty {
      color: var(--color-text-muted);
    }
  }
}
</style>
