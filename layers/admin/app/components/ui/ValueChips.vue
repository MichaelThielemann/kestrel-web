<script setup lang="ts">
import UiBadge from './Badge.vue'

defineProps<{ labels: string[] }>()
</script>

<template>
  <ul v-if="labels.length" class="ui-value-chips">
    <li v-for="label in labels" :key="label" class="ui-value-chips__item"><UiBadge variant="chip" :title="label"><span class="ui-value-chips__text">{{ label }}</span></UiBadge></li>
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
    padding: var(--k-space-2);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-subtle);
    list-style: none;
    color: var(--k-text);

    &--empty {
      padding-inline: var(--k-space-8);
      color: var(--k-text-muted);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
  .ui-value-chips__item {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;

    > .ui-badge[data-variant='chip'] {
      padding-inline: calc(var(--k-space-6) - var(--k-line));
      border: var(--k-line) solid var(--k-border);
      background: var(--k-bg-surface);
    }
  }
  .ui-value-chips__text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
